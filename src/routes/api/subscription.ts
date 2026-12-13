import { createFileRoute } from '@tanstack/react-router';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import {
  createAttemptKey,
  getAuthenticatedAppUser,
  hashActivationCode,
  isSameOriginMutation,
} from '@/lib/app-auth.server';

function errorResponse(message: string, status = 400): Response {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export const Route = createFileRoute('/api/subscription')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const [plans, settings, user] = await Promise.all([
          supabaseAdmin
            .from('subscription_plans')
            .select('plan_type, display_name, price_mwk, assistant_questions_monthly, plant_diagnoses_monthly, lifetime_access')
            .order('price_mwk'),
          supabaseAdmin.from('subscription_settings').select('payment_instructions').eq('id', 1).maybeSingle(),
          getAuthenticatedAppUser(request),
        ]);
        if (plans.error || settings.error) {
          const error = plans.error || settings.error;
          console.error('[subscription] Could not load plan information:', error?.message);
          return errorResponse('Subscription information is temporarily unavailable.', 503);
        }
        return Response.json(
          { plans: plans.data, paymentInstructions: settings.data?.payment_instructions || '', user },
          { headers: { 'Cache-Control': 'no-store' } },
        );
      },
      POST: async ({ request }) => {
        if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
        const user = await getAuthenticatedAppUser(request);
        if (!user || user.role !== 'farmer') return errorResponse('Sign in with an approved farmer account.', 401);

        let body: { activation_code?: unknown };
        try {
          body = (await request.json()) as { activation_code?: unknown };
        } catch {
          return errorResponse('Invalid request body.');
        }
        if (typeof body.activation_code !== 'string' || body.activation_code.length > 64) {
          return errorResponse('Enter a valid activation code.');
        }

        const { data, error } = await supabaseAdmin.rpc('redeem_premium_activation_code', {
          p_user_id: user.id,
          p_code_hash: await hashActivationCode(body.activation_code),
          p_attempt_key: await createAttemptKey(request, user.id),
        });
        if (error) {
          console.error('[subscription] Activation request failed:', error.message);
          return errorResponse('Premium activation is temporarily unavailable.', 503);
        }

        const result = data as { success?: boolean; reason?: string } | null;
        if (!result?.success) {
          const reason = result?.reason;
          return errorResponse(
            reason === 'locked'
              ? 'Too many incorrect attempts. Wait 15 minutes before trying again.'
              : reason === 'already_premium'
                ? 'This account already has Lifetime Premium.'
                : 'That activation code is invalid, revoked, or already used.',
            reason === 'locked' ? 429 : reason === 'already_premium' ? 409 : 400,
          );
        }

        const { data: updatedUser, error: userError } = await supabaseAdmin
          .from('users')
          .select('id, phone, email, full_name, role, district, is_approved, status, created_at, updated_at, subscription_plan')
          .eq('id', user.id)
          .single();
        if (userError || !updatedUser) {
          console.error('[subscription] Could not load activated account:', userError?.message);
          return errorResponse('Premium was activated, but account details could not be refreshed. Sign out and back in.', 500);
        }
        return Response.json({ success: true, user: updatedUser }, { headers: { 'Cache-Control': 'no-store' } });
      },
    },
  },
});
