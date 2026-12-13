import { createFileRoute } from '@tanstack/react-router';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { getAuthenticatedAppUser, hashActivationCode, isSameOriginMutation } from '@/lib/app-auth.server';

const CODE_LIMIT = 500;

function errorResponse(message: string, status = 400): Response {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function generateActivationCode(): string {
  const range = 100_000_000;
  const cutoff = Math.floor(0x1_0000_0000 / range) * range;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= cutoff);
  return String(value[0] % range).padStart(8, '0');
}

async function requireAdmin(request: Request) {
  const user = await getAuthenticatedAppUser(request);
  return user?.role === 'admin' ? user : null;
}

async function loadAdminData(request: Request): Promise<Response> {
  if (!(await requireAdmin(request))) return errorResponse('Administrator access required.', 403);
  const params = new URL(request.url).searchParams;
  const requestedStatus = params.get('status');
  const search = (params.get('search') || '').trim().toLowerCase();
  const status = ['unused', 'redeemed', 'revoked'].includes(requestedStatus || '') ? requestedStatus : null;

  const codeCounts = await Promise.all((['unused', 'redeemed', 'revoked'] as const).map(async (codeStatus) => {
    const { count, error } = await supabaseAdmin
      .from('premium_activation_codes')
      .select('id', { count: 'exact', head: true })
      .eq('status', codeStatus);
    return { status: codeStatus, count: count || 0, error };
  }));
  const farmerCounts = await Promise.all([
    supabaseAdmin.from('users').select('id', { count: 'exact', head: true }).eq('role', 'farmer').eq('subscription_plan', 'lifetime_premium'),
    supabaseAdmin.from('users').select('id', { count: 'exact', head: true }).eq('role', 'farmer').eq('subscription_plan', 'free'),
  ]);
  const settingsResult = await supabaseAdmin
    .from('subscription_settings').select('payment_instructions').eq('id', 1).maybeSingle();

  if (codeCounts.some((item) => item.error) || farmerCounts.some((item) => item.error) || settingsResult.error) {
    const error = codeCounts.find((item) => item.error)?.error || farmerCounts.find((item) => item.error)?.error || settingsResult.error;
    console.error('[premium-admin] Could not load activation dashboard:', error?.message);
    return errorResponse('Premium activation data could not be loaded.', 500);
  }

  let query = supabaseAdmin
    .from('premium_activation_codes')
    .select('id, activation_reference, payment_amount, payment_reference, intended_farmer_name, intended_farmer_phone, administrator_notes, status, created_by, created_at, redeemed_by, redeemed_at, revoked_at')
    .order('created_at', { ascending: false })
    .limit(CODE_LIMIT);
  if (status) query = query.eq('status', status);
  const { data: codeRows, error: codesError } = await query;
  if (codesError) {
    console.error('[premium-admin] Could not load activation codes:', codesError.message);
    return errorResponse('Activation codes could not be loaded.', 500);
  }

  const redeemerIds = [...new Set((codeRows || []).flatMap((code) => code.redeemed_by ? [code.redeemed_by] : []))];
  const { data: redeemers, error: redeemersError } = redeemerIds.length
    ? await supabaseAdmin.from('users').select('id, full_name, phone').in('id', redeemerIds)
    : { data: [], error: null };
  if (redeemersError) {
    console.error('[premium-admin] Could not load redeemer profiles:', redeemersError.message);
    return errorResponse('Redeemed account details could not be loaded.', 500);
  }
  const redeemerById = new Map((redeemers || []).map((user) => [user.id, user]));
  const codes = (codeRows || []).map((code) => ({
    ...code,
    redeemed_user: code.redeemed_by ? redeemerById.get(code.redeemed_by) || null : null,
  })).filter((code) => {
    if (!search) return true;
    const searchable = [
      code.activation_reference, code.payment_reference, code.intended_farmer_name, code.intended_farmer_phone,
      code.redeemed_user?.full_name, code.redeemed_user?.phone,
    ].join(' ').toLowerCase();
    return searchable.includes(search);
  });

  return Response.json({
    statistics: {
      premiumAccounts: farmerCounts[0].count || 0,
      freeAccounts: farmerCounts[1].count || 0,
      totalCodes: codeCounts.reduce((sum, item) => sum + item.count, 0),
      unusedCodes: codeCounts.find((item) => item.status === 'unused')?.count || 0,
      redeemedCodes: codeCounts.find((item) => item.status === 'redeemed')?.count || 0,
      revokedCodes: codeCounts.find((item) => item.status === 'revoked')?.count || 0,
    },
    codes,
    paymentInstructions: settingsResult.data?.payment_instructions || '',
    truncated: (codeRows || []).length === CODE_LIMIT,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

async function handleAdminMutation(request: Request): Promise<Response> {
  if (!isSameOriginMutation(request)) return errorResponse('Cross-origin request rejected.', 403);
  const admin = await requireAdmin(request);
  if (!admin) return errorResponse('Administrator access required.', 403);

  let body: {
    action?: unknown;
    farmer_name?: unknown;
    farmer_phone?: unknown;
    payment_amount?: unknown;
    payment_reference?: unknown;
    administrator_notes?: unknown;
    code_id?: unknown;
    payment_instructions?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return errorResponse('Invalid request body.');
  }

  if (body.action === 'generate') {
    const amount = Number(body.payment_amount);
    if (!Number.isInteger(amount) || amount < 25_000) {
      return errorResponse('Confirm a payment of at least MK25,000 before generating a code.');
    }
    if (typeof body.payment_reference !== 'string' || !body.payment_reference.trim()) {
      return errorResponse('Enter the payment reference or receipt number.');
    }
    if (body.farmer_name !== undefined && typeof body.farmer_name !== 'string') return errorResponse('Invalid farmer name.');
    if (body.farmer_phone !== undefined && typeof body.farmer_phone !== 'string') return errorResponse('Invalid farmer phone.');
    if (body.administrator_notes !== undefined && typeof body.administrator_notes !== 'string') return errorResponse('Invalid administrator notes.');

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateActivationCode();
      const { data, error } = await supabaseAdmin.rpc('create_premium_activation_code', {
        p_actor_user_id: admin.id,
        p_activation_reference: `AC-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
        p_code_hash: await hashActivationCode(code),
        p_payment_amount: amount,
        p_payment_reference: body.payment_reference.trim(),
        p_intended_farmer_name: (body.farmer_name as string | undefined)?.trim() || null,
        p_intended_farmer_phone: (body.farmer_phone as string | undefined)?.trim() || null,
        p_administrator_notes: (body.administrator_notes as string | undefined)?.trim() || null,
      });
      if (!error && data) return Response.json({ code, id: data }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
      if (error?.code !== '23505') {
        console.error('[premium-admin] Code generation failed:', error?.message);
        return errorResponse('Activation code could not be generated.', 500);
      }
    }
    return errorResponse('Could not generate a unique code. Please try again.', 503);
  }

  if (body.action === 'revoke') {
    if (typeof body.code_id !== 'string') return errorResponse('Select an activation code to revoke.');
    const { data, error } = await supabaseAdmin.rpc('revoke_premium_activation_code', {
      p_actor_user_id: admin.id,
      p_activation_code_id: body.code_id,
    });
    if (error) {
      console.error('[premium-admin] Code revocation failed:', error.message);
      return errorResponse('Activation code could not be revoked.', 500);
    }
    if (!data) return errorResponse('Only unused activation codes can be revoked.', 409);
    return Response.json({ success: true });
  }

  if (body.action === 'update-payment-instructions') {
    if (typeof body.payment_instructions !== 'string' || body.payment_instructions.length > 5000) {
      return errorResponse('Payment instructions must be 5,000 characters or fewer.');
    }
    const { error } = await supabaseAdmin.from('subscription_settings').upsert({
      id: 1,
      payment_instructions: body.payment_instructions.trim(),
      updated_by: admin.id,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      console.error('[premium-admin] Payment instructions update failed:', error.message);
      return errorResponse('Payment instructions could not be saved.', 500);
    }
    return Response.json({ success: true });
  }
  return errorResponse('Unknown admin action.');
}

export const Route = createFileRoute('/api/admin/premium-codes')({
  server: {
    handlers: {
      GET: async ({ request }) => loadAdminData(request),
      POST: async ({ request }) => handleAdminMutation(request),
    },
  },
});
