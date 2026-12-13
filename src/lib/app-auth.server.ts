import { supabaseAdmin } from '@/integrations/supabase/client.server';
import type { User } from '@/types';

const SESSION_COOKIE = 'tchuki_app_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const PASSWORD_ITERATIONS = 600_000;
const encoder = new TextEncoder();

export type AppSessionUser = Pick<
  User,
  | 'id'
  | 'phone'
  | 'email'
  | 'full_name'
  | 'role'
  | 'district'
  | 'is_approved'
  | 'status'
  | 'created_at'
  | 'updated_at'
  | 'subscription_plan'
>;

function getSessionSecret(): string {
  const secret = process.env['TCHUKI_SESSION_SECRET'];
  if (!secret || secret.length < 32) {
    throw new Error('TCHUKI_SESSION_SECRET must be set to a random value of at least 32 characters.');
  }
  return secret;
}

export function validateSessionSecret(): void {
  getSessionSecret();
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function getHmacKey(usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(getSessionSecret()), { name: 'HMAC', hash: 'SHA-256' }, false, usages);
}

export async function createSessionToken(userId: string): Promise<string> {
  const payload = encodeBase64Url(
    encoder.encode(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS })),
  );
  const signature = await crypto.subtle.sign('HMAC', await getHmacKey(['sign']), encoder.encode(payload));
  return `${payload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export function sessionCookie(token: string, request: Request): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function clearSessionCookie(request: Request): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}

function readCookie(request: Request, name: string): string | null {
  const value = request.headers.get('cookie');
  if (!value) return null;
  for (const part of value.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=') || null;
  }
  return null;
}

export async function getAuthenticatedAppUser(request: Request): Promise<AppSessionUser | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;

  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;
  let session: { sub?: unknown; exp?: unknown };
  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      await getHmacKey(['verify']),
      decodeBase64Url(signature),
      encoder.encode(payload),
    );
    if (!valid) return null;
    session = JSON.parse(new TextDecoder().decode(decodeBase64Url(payload))) as typeof session;
  } catch {
    return null;
  }
  if (typeof session.sub !== 'string' || typeof session.exp !== 'number' || session.exp <= Date.now() / 1000) return null;

  const { data, error } = await supabaseAdmin
    .from('users')
    .select('id, phone, email, full_name, role, district, is_approved, status, created_at, updated_at, subscription_plan')
    .eq('id', session.sub)
    .maybeSingle();
  if (error) throw new Error(`Could not validate app session: ${error.message}`);
  if (!data || !['admin', 'farmer'].includes(data.role)) return null;
  if (data.role === 'farmer' && data.status !== 'approved') return null;
  return data as AppSessionUser;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PASSWORD_ITERATIONS, hash: 'SHA-256' },
    material,
    256,
  );
  return `pbkdf2_sha256$${PASSWORD_ITERATIONS}$${encodeBase64Url(salt)}$${encodeBase64Url(new Uint8Array(derived))}`;
}

function bytesMatch(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

export async function verifyPassword(
  password: string,
  stored: string | null,
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (!stored) return { valid: false, needsUpgrade: false };
  if (!stored.startsWith('pbkdf2_sha256$')) return { valid: stored === password, needsUpgrade: stored === password };

  const [, iterationText, saltText, hashText] = stored.split('$');
  const iterations = Number(iterationText);
  if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000 || !saltText || !hashText) {
    return { valid: false, needsUpgrade: false };
  }
  try {
    const salt = decodeBase64Url(saltText);
    const expected = decodeBase64Url(hashText);
    const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const actual = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      material,
      expected.length * 8,
    );
    return { valid: bytesMatch(new Uint8Array(actual), expected), needsUpgrade: iterations < PASSWORD_ITERATIONS };
  } catch {
    return { valid: false, needsUpgrade: false };
  }
}

export async function hashActivationCode(code: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(getSessionSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(code));
  return encodeBase64Url(new Uint8Array(digest));
}

export async function createAttemptKey(request: Request, userId: string): Promise<string> {
  const digest = await crypto.subtle.sign(
    'HMAC',
    await getHmacKey(['sign']),
    encoder.encode(`${userId}:${request.headers.get('cf-connecting-ip') || 'unknown'}`),
  );
  return encodeBase64Url(new Uint8Array(digest));
}

export function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get('origin');
  return Boolean(origin) && origin === new URL(request.url).origin;
}

export function safeUser(user: AppSessionUser): AppSessionUser {
  return user;
}

export async function checkMonthlyAiQuota(
  request: Request,
  feature: 'assistant' | 'plant_doctor',
): Promise<Response | null> {
  const user = await getAuthenticatedAppUser(request);
  if (!user) return Response.json({ error: 'Sign in with an approved account to use AI features.' }, { status: 401 });
  if (user.role === 'admin') return null;
  if (user.role !== 'farmer') return Response.json({ error: 'An approved farmer account is required to use AI features.' }, { status: 403 });

  const { data, error } = await supabaseAdmin.rpc('consume_monthly_ai_usage', { p_user_id: user.id, p_feature: feature });
  if (error) {
    console.error('[ai-quota] Could not consume monthly allowance:', error.message);
    return Response.json({ error: 'AI usage could not be verified. Please try again later.' }, { status: 503 });
  }
  const result = data as { allowed?: boolean; reason?: string; used?: number; limit?: number } | null;
  if (result?.allowed) return null;
  if (result?.reason === 'limit_reached') {
    return Response.json(
      {
        code: 'ai_limit_reached',
        used: result.used,
        limit: result.limit,
        error: 'You have reached your Free AI usage limit. Upgrade to ChukFarm Premium for more farming assistance.',
      },
      { status: 429 },
    );
  }
  return Response.json({ error: 'An approved farmer account is required to use AI features.' }, { status: 403 });
}
