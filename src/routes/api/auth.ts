import { createFileRoute } from '@tanstack/react-router';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import {
  clearSessionCookie,
  createAttemptKey,
  createSessionToken,
  getAuthenticatedAppUser,
  hashActivationCode,
  hashPassword,
  isSameOriginMutation,
  safeUser,
  sessionCookie,
  validateSessionSecret,
  verifyPassword,
  type AppSessionUser,
} from '@/lib/app-auth.server';

type AuthBody = {
  action?: unknown;
  role?: unknown;
  identifier?: unknown;
  password?: unknown;
  full_name?: unknown;
  phone?: unknown;
  district?: unknown;
  plan?: unknown;
  activation_code?: unknown;
  current_password?: unknown;
  new_password?: unknown;
};

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function badRequest(message: string, status = 400, code?: string): Response {
  return Response.json(
    { error: message, ...(code ? { code } : {}) },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

async function handleLogin(body: AuthBody, request: Request): Promise<Response> {
  if (!isString(body.password) || !body.password || !isString(body.identifier) || !body.identifier) {
    return badRequest('Enter your login details.');
  }
  if (body.role !== 'farmer' && body.role !== 'admin') return badRequest('Invalid account type.');
  try {
    validateSessionSecret();
  } catch (error) {
    console.error('[auth] Session configuration is unavailable:', error);
    return badRequest('Sign-in is temporarily unavailable.', 503, 'session_configuration_failed');
  }

  let query = supabaseAdmin.from('users').select('*').eq('role', body.role);
  query = body.role === 'farmer' ? query.eq('phone', body.identifier.trim()) : query.eq('email', body.identifier.trim());
  const { data: user, error } = await query.maybeSingle();
  if (error) {
    console.error('[auth] Account lookup failed:', error.message);
    return badRequest('Sign-in is temporarily unavailable.', 503, 'account_lookup_failed');
  }
  if (!user) return badRequest('invalid_credentials', 401);

  const password = await verifyPassword(body.password, user.password_hash);
  if (!password.valid) return badRequest('invalid_credentials', 401);
  if (user.role === 'farmer' && user.status !== 'approved') {
    return badRequest(user.status === 'suspended' ? 'suspended' : user.status, 403);
  }

  if (password.needsUpgrade) {
    let passwordHash: string;
    try {
      passwordHash = await hashPassword(body.password);
    } catch (error) {
      console.error('[auth] Password hash creation failed:', error);
      return badRequest('Sign-in is temporarily unavailable.', 503, 'password_hashing_failed');
    }

    const { error: updateError } = await supabaseAdmin
      .from('users')
      .update({ password_hash: passwordHash, updated_at: new Date().toISOString() })
      .eq('id', user.id);
    if (updateError) {
      console.error('[auth] Password hash migration failed:', updateError.message);
      return badRequest('Sign-in is temporarily unavailable.', 503, 'password_migration_failed');
    }
  }

  const sessionUser = {
    id: user.id,
    phone: user.phone,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    district: user.district,
    is_approved: user.is_approved,
    status: user.status,
    created_at: user.created_at,
    updated_at: user.updated_at,
    subscription_plan: user.subscription_plan,
  } as AppSessionUser;
  let token: string;
  try {
    token = await createSessionToken(user.id);
  } catch (error) {
    console.error('[auth] Session creation failed:', error);
    return badRequest('Sign-in is temporarily unavailable.', 503, 'session_creation_failed');
  }
  const headers = new Headers({ 'Set-Cookie': sessionCookie(token, request) });
  return Response.json({ user: safeUser(sessionUser) }, { headers, status: 200 });
}

async function handleRegister(body: AuthBody, request: Request): Promise<Response> {
  if (
    !isString(body.full_name) || !body.full_name.trim() || body.full_name.trim().length > 120 ||
    !isString(body.phone) || !body.phone.trim() || body.phone.trim().length > 32 ||
    !isString(body.district) || !body.district.trim() ||
    !isString(body.password) || body.password.length < 6 || body.password.length > 256
  ) {
    return badRequest('Complete all registration fields and use a password of at least 6 characters.');
  }
  if (body.plan !== undefined && body.plan !== 'free' && body.plan !== 'lifetime_premium') {
    return badRequest('Invalid subscription plan.');
  }
  if (
    body.plan === 'lifetime_premium' &&
    (!isString(body.activation_code) || !/^\d{8}$/.test(body.activation_code))
  ) {
    return badRequest('Enter the 8-digit activation code, or choose the Free plan.');
  }

  const phone = body.phone.trim();
  const { data: existingUser, error: existingError } = await supabaseAdmin
    .from('users')
    .select('id')
    .eq('phone', phone)
    .maybeSingle();
  if (existingError) {
    console.error('[auth] Registration lookup failed:', existingError.message);
    return badRequest('Registration is temporarily unavailable.', 503);
  }
  if (existingUser) return badRequest('phone_registered', 409);

  const { data: user, error: insertError } = await supabaseAdmin
    .from('users')
    .insert({
      full_name: body.full_name.trim(),
      phone,
      district: body.district.trim(),
      password_hash: await hashPassword(body.password),
      role: 'farmer',
      status: 'pending',
      is_approved: false,
      subscription_plan: 'free',
    })
    .select('id, phone, email, full_name, role, district, is_approved, status, created_at, updated_at, subscription_plan')
    .single();
  if (insertError || !user) {
    console.error('[auth] Registration failed:', insertError?.message || 'No user row was returned.');
    return badRequest('Registration failed. Please try again.', 500);
  }

  let premiumActivated = false;
  let activationMessage: string | null = null;
  if (body.plan === 'lifetime_premium' && isString(body.activation_code)) {
    try {
      const { data, error: redemptionError } = await supabaseAdmin.rpc('redeem_premium_activation_code', {
        p_user_id: user.id,
        p_code_hash: await hashActivationCode(body.activation_code),
        p_attempt_key: await createAttemptKey(request, user.id),
      });
      if (redemptionError) throw redemptionError;
      const result = data as { success?: boolean; reason?: string } | null;
      premiumActivated = result?.success === true;
      if (!premiumActivated) activationMessage = result?.reason || 'invalid';
    } catch (error) {
      console.error('[auth] Premium registration activation failed:', error);
      activationMessage = 'activation_unavailable';
    }
  }

  return Response.json({ registered: true, user, premiumActivated, activationMessage }, { status: 201 });
}

async function handleAuthPost(request: Request): Promise<Response> {
  if (!isSameOriginMutation(request)) return badRequest('Cross-origin request rejected.', 403);
  let body: AuthBody;
  try {
    body = (await request.json()) as AuthBody;
  } catch {
    return badRequest('Invalid request body.');
  }

  if (body.action === 'login') {
    try {
      return await handleLogin(body, request);
    } catch (error) {
      console.error('[auth] Sign-in processing failed:', error);
      return badRequest('Sign-in is temporarily unavailable.', 503, 'sign_in_processing_failed');
    }
  }
  if (body.action === 'register') return handleRegister(body, request);
  if (body.action === 'logout') {
    return Response.json({ success: true }, { headers: { 'Set-Cookie': clearSessionCookie(request) } });
  }

  const user = await getAuthenticatedAppUser(request);
  if (!user) return badRequest('unauthorized', 401);

  if (body.action === 'update-profile') {
    if (!isString(body.full_name) || !body.full_name.trim() || body.full_name.trim().length > 120) {
      return badRequest('Enter a valid name.');
    }
    if (!isString(body.district) || !body.district.trim()) return badRequest('Select a district.');
    const { data, error } = await supabaseAdmin
      .from('users')
      .update({ full_name: body.full_name.trim(), district: body.district.trim(), updated_at: new Date().toISOString() })
      .eq('id', user.id)
      .select('id, phone, email, full_name, role, district, is_approved, status, created_at, updated_at, subscription_plan')
      .single();
    if (error || !data) {
      console.error('[auth] Profile update failed:', error?.message || 'No user row was returned.');
      return badRequest('Profile could not be updated.', 500);
    }
    return Response.json({ user: data });
  }

  if (body.action === 'change-password') {
    if (
      !isString(body.current_password) || !isString(body.new_password) ||
      body.new_password.length < 6 || body.new_password.length > 256
    ) {
      return badRequest('Enter your current password and a new password of at least 6 characters.');
    }
    const { data: account, error } = await supabaseAdmin
      .from('users').select('password_hash').eq('id', user.id).single();
    if (error || !account) return badRequest('Account could not be verified.', 500);
    const password = await verifyPassword(body.current_password, account.password_hash);
    if (!password.valid) return badRequest('Current password is incorrect.', 401);

    const { error: updateError } = await supabaseAdmin
      .from('users')
      .update({ password_hash: await hashPassword(body.new_password), updated_at: new Date().toISOString() })
      .eq('id', user.id);
    if (updateError) {
      console.error('[auth] Password update failed:', updateError.message);
      return badRequest('Password could not be updated.', 500);
    }
    return Response.json({ success: true });
  }
  return badRequest('Unknown authentication action.');
}

export const Route = createFileRoute('/api/auth')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await getAuthenticatedAppUser(request);
        return user
          ? Response.json({ user }, { headers: { 'Cache-Control': 'no-store' } })
          : badRequest('unauthorized', 401);
      },
      POST: async ({ request }) => handleAuthPost(request),
    },
  },
});
