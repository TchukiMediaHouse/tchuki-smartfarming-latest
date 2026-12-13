ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'free'
    CHECK (subscription_plan IN ('free', 'lifetime_premium'));

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS is_free BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  plan_type TEXT PRIMARY KEY CHECK (plan_type IN ('free', 'lifetime_premium')),
  display_name TEXT NOT NULL,
  price_mwk INTEGER NOT NULL CHECK (price_mwk >= 0),
  assistant_questions_monthly INTEGER NOT NULL CHECK (assistant_questions_monthly >= 0),
  plant_diagnoses_monthly INTEGER NOT NULL CHECK (plant_diagnoses_monthly >= 0),
  lifetime_access BOOLEAN NOT NULL DEFAULT false
);

INSERT INTO public.subscription_plans
  (plan_type, display_name, price_mwk, assistant_questions_monthly, plant_diagnoses_monthly, lifetime_access)
VALUES
  ('free', 'Free Farmer', 0, 5, 2, false),
  ('lifetime_premium', 'Premium Farmer Lifetime', 25000, 100, 30, true)
ON CONFLICT (plan_type) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  price_mwk = EXCLUDED.price_mwk,
  assistant_questions_monthly = EXCLUDED.assistant_questions_monthly,
  plant_diagnoses_monthly = EXCLUDED.plant_diagnoses_monthly,
  lifetime_access = EXCLUDED.lifetime_access;

CREATE TABLE IF NOT EXISTS public.premium_activation_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activation_reference TEXT NOT NULL UNIQUE,
  code_hash TEXT NOT NULL UNIQUE,
  payment_amount INTEGER NOT NULL CHECK (payment_amount >= 25000),
  payment_reference TEXT NOT NULL CHECK (length(trim(payment_reference)) > 0),
  intended_farmer_name TEXT,
  intended_farmer_phone TEXT,
  administrator_notes TEXT,
  status TEXT NOT NULL DEFAULT 'unused' CHECK (status IN ('unused', 'redeemed', 'revoked')),
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  redeemed_by UUID REFERENCES public.users(id),
  redeemed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  CHECK (
    (status = 'unused' AND redeemed_by IS NULL AND redeemed_at IS NULL AND revoked_at IS NULL)
    OR (status = 'redeemed' AND redeemed_by IS NOT NULL AND redeemed_at IS NOT NULL AND revoked_at IS NULL)
    OR (status = 'revoked' AND redeemed_by IS NULL AND redeemed_at IS NULL AND revoked_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS premium_activation_codes_status_created_idx
  ON public.premium_activation_codes (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.farmer_subscriptions (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  plan_type TEXT NOT NULL DEFAULT 'free' REFERENCES public.subscription_plans(plan_type),
  subscription_status TEXT NOT NULL DEFAULT 'active' CHECK (subscription_status IN ('active', 'pending')),
  lifetime_access BOOLEAN NOT NULL DEFAULT false,
  activated_at TIMESTAMPTZ,
  activation_code_id UUID UNIQUE REFERENCES public.premium_activation_codes(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (plan_type = 'lifetime_premium' AND lifetime_access)
    OR (plan_type = 'free' AND NOT lifetime_access)
  )
);

INSERT INTO public.farmer_subscriptions (user_id, plan_type, subscription_status)
SELECT id, 'free', 'active'
FROM public.users
WHERE role = 'farmer'
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.premium_activation_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  attempt_key TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  succeeded BOOLEAN NOT NULL DEFAULT false,
  outcome TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS premium_activation_attempts_key_time_idx
  ON public.premium_activation_attempts (attempt_key, attempted_at DESC);
CREATE INDEX IF NOT EXISTS premium_activation_attempts_user_time_idx
  ON public.premium_activation_attempts (user_id, attempted_at DESC);

CREATE TABLE IF NOT EXISTS public.subscription_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  target_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  activation_code_id UUID REFERENCES public.premium_activation_codes(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscription_audit_logs_created_idx
  ON public.subscription_audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS public.monthly_ai_usage (
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL CHECK (feature IN ('assistant', 'plant_doctor')),
  month_start DATE NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, feature, month_start)
);

CREATE TABLE IF NOT EXISTS public.subscription_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  payment_instructions TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.subscription_settings (id, payment_instructions)
VALUES (1, '')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.premium_activation_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.premium_activation_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.subscription_plans FROM anon, authenticated;
REVOKE ALL ON public.farmer_subscriptions FROM anon, authenticated;
REVOKE ALL ON public.premium_activation_codes FROM anon, authenticated;
REVOKE ALL ON public.premium_activation_attempts FROM anon, authenticated;
REVOKE ALL ON public.subscription_audit_logs FROM anon, authenticated;
REVOKE ALL ON public.monthly_ai_usage FROM anon, authenticated;
REVOKE ALL ON public.subscription_settings FROM anon, authenticated;
GRANT ALL ON public.subscription_plans TO service_role;
GRANT ALL ON public.farmer_subscriptions TO service_role;
GRANT ALL ON public.premium_activation_codes TO service_role;
GRANT ALL ON public.premium_activation_attempts TO service_role;
GRANT ALL ON public.subscription_audit_logs TO service_role;
GRANT ALL ON public.monthly_ai_usage TO service_role;
GRANT ALL ON public.subscription_settings TO service_role;

DROP POLICY IF EXISTS "App access" ON public.users;
REVOKE ALL ON public.users FROM anon, authenticated;
GRANT SELECT (
  id, full_name
) ON public.users TO anon, authenticated;
CREATE POLICY "Public user profile read"
  ON public.users FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "App access" ON public.lessons;
REVOKE ALL ON public.lessons FROM anon, authenticated;
GRANT ALL ON public.lessons TO service_role;

DROP POLICY IF EXISTS "App access" ON public.market_prices;
REVOKE ALL ON public.market_prices FROM anon, authenticated;
GRANT ALL ON public.market_prices TO service_role;

CREATE OR REPLACE FUNCTION public.create_premium_activation_code(
  p_actor_user_id UUID,
  p_activation_reference TEXT,
  p_code_hash TEXT,
  p_payment_amount INTEGER,
  p_payment_reference TEXT,
  p_intended_farmer_name TEXT DEFAULT NULL,
  p_intended_farmer_phone TEXT DEFAULT NULL,
  p_administrator_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_code_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_actor_user_id AND role = 'admin') THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  IF p_payment_amount < 25000 OR length(trim(coalesce(p_payment_reference, ''))) = 0 THEN
    RAISE EXCEPTION 'Confirmed payment of at least MK25,000 and payment reference are required';
  END IF;

  INSERT INTO public.premium_activation_codes (
    activation_reference, code_hash, payment_amount, payment_reference,
    intended_farmer_name, intended_farmer_phone, administrator_notes, created_by
  )
  VALUES (
    p_activation_reference, p_code_hash, p_payment_amount, trim(p_payment_reference),
    nullif(trim(p_intended_farmer_name), ''), nullif(trim(p_intended_farmer_phone), ''),
    nullif(trim(p_administrator_notes), ''), p_actor_user_id
  )
  RETURNING id INTO v_code_id;

  INSERT INTO public.subscription_audit_logs (actor_user_id, activation_code_id, action, details)
  VALUES (p_actor_user_id, v_code_id, 'code_created',
    jsonb_build_object('payment_amount', p_payment_amount, 'payment_reference', trim(p_payment_reference)));
  RETURN v_code_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_premium_activation_code(
  p_actor_user_id UUID,
  p_activation_code_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_updated_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_actor_user_id AND role = 'admin') THEN
    RAISE EXCEPTION 'Administrator access required';
  END IF;
  UPDATE public.premium_activation_codes
  SET status = 'revoked', revoked_at = now()
  WHERE id = p_activation_code_id AND status = 'unused'
  RETURNING id INTO v_updated_id;
  IF v_updated_id IS NULL THEN RETURN false; END IF;
  INSERT INTO public.subscription_audit_logs (actor_user_id, activation_code_id, action)
  VALUES (p_actor_user_id, p_activation_code_id, 'code_revoked');
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_premium_activation_code(
  p_user_id UUID,
  p_code_hash TEXT,
  p_attempt_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v_code public.premium_activation_codes%ROWTYPE;
  v_recent_attempts INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  SELECT * INTO v_user FROM public.users WHERE id = p_user_id AND role = 'farmer';
  IF NOT FOUND THEN
    INSERT INTO public.premium_activation_attempts (user_id, attempt_key, succeeded, outcome)
    VALUES (p_user_id, p_attempt_key, false, 'not_eligible');
    INSERT INTO public.subscription_audit_logs (actor_user_id, target_user_id, action)
    VALUES (p_user_id, p_user_id, 'activation_failed');
    RETURN jsonb_build_object('success', false, 'reason', 'not_eligible');
  END IF;
  IF v_user.subscription_plan = 'lifetime_premium' THEN
    INSERT INTO public.premium_activation_attempts (user_id, attempt_key, succeeded, outcome)
    VALUES (p_user_id, p_attempt_key, false, 'already_premium');
    INSERT INTO public.subscription_audit_logs (actor_user_id, target_user_id, action)
    VALUES (p_user_id, p_user_id, 'activation_failed');
    RETURN jsonb_build_object('success', false, 'reason', 'already_premium');
  END IF;

  SELECT count(*) INTO v_recent_attempts
  FROM public.premium_activation_attempts
  WHERE (user_id = p_user_id OR attempt_key = p_attempt_key)
    AND attempted_at > now() - interval '15 minutes'
    AND NOT succeeded;
  IF v_recent_attempts >= 5 THEN
    INSERT INTO public.premium_activation_attempts (user_id, attempt_key, succeeded, outcome)
    VALUES (p_user_id, p_attempt_key, false, 'locked');
    INSERT INTO public.subscription_audit_logs (actor_user_id, target_user_id, action)
    VALUES (p_user_id, p_user_id, 'activation_rate_limited');
    RETURN jsonb_build_object('success', false, 'reason', 'locked');
  END IF;

  SELECT * INTO v_code FROM public.premium_activation_codes WHERE code_hash = p_code_hash FOR UPDATE;
  IF NOT FOUND OR v_code.status <> 'unused' OR v_code.payment_amount < 25000
      OR length(trim(v_code.payment_reference)) = 0 THEN
    INSERT INTO public.premium_activation_attempts (user_id, attempt_key, succeeded, outcome)
    VALUES (p_user_id, p_attempt_key, false, 'invalid');
    INSERT INTO public.subscription_audit_logs (actor_user_id, target_user_id, action)
    VALUES (p_user_id, p_user_id, 'activation_failed');
    RETURN jsonb_build_object('success', false, 'reason', 'invalid');
  END IF;

  IF (
    v_code.intended_farmer_phone IS NOT NULL
    AND regexp_replace(v_code.intended_farmer_phone, '\D', '', 'g')
        <> regexp_replace(coalesce(v_user.phone, ''), '\D', '', 'g')
  ) OR (
    v_code.intended_farmer_name IS NOT NULL
    AND lower(trim(v_code.intended_farmer_name)) <> lower(trim(v_user.full_name))
  ) THEN
    INSERT INTO public.premium_activation_attempts (user_id, attempt_key, succeeded, outcome)
    VALUES (p_user_id, p_attempt_key, false, 'intended_farmer_mismatch');
    INSERT INTO public.subscription_audit_logs (actor_user_id, target_user_id, activation_code_id, action)
    VALUES (p_user_id, p_user_id, v_code.id, 'activation_failed');
    RETURN jsonb_build_object('success', false, 'reason', 'invalid');
  END IF;

  UPDATE public.premium_activation_codes
  SET status = 'redeemed', redeemed_by = p_user_id, redeemed_at = now()
  WHERE id = v_code.id AND status = 'unused';
  IF NOT FOUND THEN
    INSERT INTO public.premium_activation_attempts (user_id, attempt_key, succeeded, outcome)
    VALUES (p_user_id, p_attempt_key, false, 'already_redeemed');
    INSERT INTO public.subscription_audit_logs (actor_user_id, target_user_id, activation_code_id, action)
    VALUES (p_user_id, p_user_id, v_code.id, 'activation_failed');
    RETURN jsonb_build_object('success', false, 'reason', 'invalid');
  END IF;

  INSERT INTO public.farmer_subscriptions (
    user_id, plan_type, subscription_status, lifetime_access, activated_at, activation_code_id, updated_at
  )
  VALUES (p_user_id, 'lifetime_premium', 'active', true, now(), v_code.id, now())
  ON CONFLICT (user_id) DO UPDATE SET
    plan_type = 'lifetime_premium',
    subscription_status = 'active',
    lifetime_access = true,
    activated_at = coalesce(farmer_subscriptions.activated_at, now()),
    activation_code_id = EXCLUDED.activation_code_id,
    updated_at = now();

  UPDATE public.users SET subscription_plan = 'lifetime_premium' WHERE id = p_user_id;
  INSERT INTO public.premium_activation_attempts (user_id, attempt_key, succeeded, outcome)
  VALUES (p_user_id, p_attempt_key, true, 'redeemed');
  INSERT INTO public.subscription_audit_logs (actor_user_id, target_user_id, activation_code_id, action)
  VALUES (p_user_id, p_user_id, v_code.id, 'premium_activated');
  RETURN jsonb_build_object('success', true, 'plan_type', 'lifetime_premium');
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_monthly_ai_usage(p_user_id UUID, p_feature TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v_month DATE := date_trunc('month', now())::date;
  v_limit INTEGER;
  v_used INTEGER;
  v_plan TEXT;
BEGIN
  IF p_feature NOT IN ('assistant', 'plant_doctor') THEN RAISE EXCEPTION 'Unsupported AI feature'; END IF;
  SELECT * INTO v_user FROM public.users WHERE id = p_user_id;
  IF NOT FOUND OR (v_user.role = 'farmer' AND v_user.status <> 'approved') THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'unauthorized');
  END IF;
  IF v_user.role = 'admin' THEN
    RETURN jsonb_build_object('allowed', true, 'plan_type', 'admin', 'used', 0, 'limit', null);
  END IF;
  v_plan := CASE WHEN v_user.subscription_plan = 'lifetime_premium' THEN 'lifetime_premium' ELSE 'free' END;
  SELECT CASE WHEN p_feature = 'assistant' THEN assistant_questions_monthly ELSE plant_diagnoses_monthly END
  INTO v_limit FROM public.subscription_plans WHERE plan_type = v_plan;

  INSERT INTO public.monthly_ai_usage (user_id, feature, month_start, used_count)
  VALUES (p_user_id, p_feature, v_month, 0)
  ON CONFLICT (user_id, feature, month_start) DO NOTHING;
  SELECT used_count INTO v_used FROM public.monthly_ai_usage
  WHERE user_id = p_user_id AND feature = p_feature AND month_start = v_month FOR UPDATE;
  IF v_used >= v_limit THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'limit_reached', 'plan_type', v_plan,
      'used', v_used, 'limit', v_limit, 'resets_at', (v_month + interval '1 month')::date);
  END IF;
  UPDATE public.monthly_ai_usage SET used_count = used_count + 1, updated_at = now()
  WHERE user_id = p_user_id AND feature = p_feature AND month_start = v_month
  RETURNING used_count INTO v_used;
  RETURN jsonb_build_object('allowed', true, 'plan_type', v_plan, 'used', v_used, 'limit', v_limit,
    'resets_at', (v_month + interval '1 month')::date);
END;
$$;

REVOKE ALL ON FUNCTION public.create_premium_activation_code(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_premium_activation_code(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_premium_activation_code(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_monthly_ai_usage(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_premium_activation_code(UUID, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_premium_activation_code(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.redeem_premium_activation_code(UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_monthly_ai_usage(UUID, TEXT) TO service_role;
