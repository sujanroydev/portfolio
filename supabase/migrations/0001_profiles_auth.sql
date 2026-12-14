-- =============================================================================
-- Supabase Authentication, Profiles & Notifications Schema Migration
-- =============================================================================

-- 1. Profiles table (supports both direct Google OAuth users and email/password users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  google_id TEXT UNIQUE,
  full_name TEXT,
  email TEXT UNIQUE,
  avatar_url TEXT,
  provider TEXT NOT NULL DEFAULT 'email',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  last_sign_in_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS profiles_email_idx ON public.profiles (email);
CREATE INDEX IF NOT EXISTS profiles_google_id_idx ON public.profiles (google_id);

-- 2. Notifications table linked to profiles
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx
  ON public.notifications (user_id, created_at DESC);

-- 3. Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Restrict direct table privileges to prevent column tampering / privilege escalation
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, google_id, full_name, email, avatar_url, provider, email_verified, last_sign_in_at, created_at, updated_at)
  ON public.profiles TO authenticated;
GRANT UPDATE (full_name, avatar_url, updated_at)
  ON public.profiles TO authenticated;

REVOKE ALL ON public.notifications FROM anon, authenticated;
GRANT SELECT (id, user_id, title, message, type, is_read, created_at)
  ON public.notifications TO authenticated;
GRANT UPDATE (is_read)
  ON public.notifications TO authenticated;

-- 4. RLS policies for profiles
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 5. RLS policies for notifications
DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
CREATE POLICY "Users can update own notifications"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. Automatically maintain updated_at on profile updates
CREATE OR REPLACE FUNCTION public.set_profile_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_profile_updated_at();

-- 7. Automatically create a profile when a user registers in auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  extracted_name TEXT;
  extracted_avatar TEXT;
  extracted_provider TEXT;
  verified BOOLEAN;
BEGIN
  extracted_name := NULLIF(
    BTRIM(
      COALESCE(
        NEW.raw_user_meta_data ->> 'full_name',
        NEW.raw_user_meta_data ->> 'name',
        ''
      )
    ),
    ''
  );

  extracted_avatar := NULLIF(
    BTRIM(
      COALESCE(
        NEW.raw_user_meta_data ->> 'avatar_url',
        NEW.raw_user_meta_data ->> 'picture',
        ''
      )
    ),
    ''
  );

  extracted_provider := COALESCE(
    NULLIF(NEW.raw_app_meta_data ->> 'provider', ''),
    'email'
  );

  verified := (NEW.email_confirmed_at IS NOT NULL OR NEW.confirmed_at IS NOT NULL);

  INSERT INTO public.profiles (
    id,
    full_name,
    email,
    avatar_url,
    provider,
    email_verified,
    last_sign_in_at,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    extracted_name,
    LOWER(NEW.email),
    extracted_avatar,
    extracted_provider,
    verified,
    NEW.last_sign_in_at,
    COALESCE(NEW.created_at, NOW()),
    NOW()
  )
  ON CONFLICT (email) DO UPDATE
  SET
    full_name = COALESCE(public.profiles.full_name, EXCLUDED.full_name),
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url),
    email_verified = (public.profiles.email_verified OR EXCLUDED.email_verified),
    last_sign_in_at = COALESCE(EXCLUDED.last_sign_in_at, public.profiles.last_sign_in_at),
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 8. Keep profile metadata synchronized when auth.users is updated
CREATE OR REPLACE FUNCTION public.handle_user_updated()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  extracted_name TEXT;
  extracted_avatar TEXT;
  extracted_provider TEXT;
  verified BOOLEAN;
BEGIN
  extracted_name := NULLIF(
    BTRIM(
      COALESCE(
        NEW.raw_user_meta_data ->> 'full_name',
        NEW.raw_user_meta_data ->> 'name',
        ''
      )
    ),
    ''
  );

  IF NEW.raw_user_meta_data ? 'avatar_url' THEN
    extracted_avatar := NULLIF(
      BTRIM(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')),
      ''
    );
  ELSE
    extracted_avatar := NULLIF(
      BTRIM(COALESCE(NEW.raw_user_meta_data ->> 'picture', '')),
      ''
    );
  END IF;

  extracted_provider := COALESCE(
    NULLIF(NEW.raw_app_meta_data ->> 'provider', ''),
    'email'
  );

  verified := (NEW.email_confirmed_at IS NOT NULL OR NEW.confirmed_at IS NOT NULL);

  UPDATE public.profiles
  SET
    email = LOWER(NEW.email),
    provider = CASE
      WHEN public.profiles.google_id IS NOT NULL THEN public.profiles.provider
      ELSE extracted_provider
    END,
    full_name = COALESCE(extracted_name, public.profiles.full_name),
    avatar_url = CASE
      WHEN NEW.raw_user_meta_data ? 'avatar_url' THEN extracted_avatar
      ELSE COALESCE(extracted_avatar, public.profiles.avatar_url)
    END,
    email_verified = (public.profiles.email_verified OR verified),
    last_sign_in_at = COALESCE(NEW.last_sign_in_at, public.profiles.last_sign_in_at),
    updated_at = NOW()
  WHERE id = NEW.id OR email = LOWER(NEW.email);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF email, email_confirmed_at, last_sign_in_at, raw_user_meta_data, raw_app_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_updated();

-- 9. Backfill profiles for any pre-existing auth.users rows
INSERT INTO public.profiles (
  id,
  full_name,
  email,
  avatar_url,
  provider,
  email_verified,
  last_sign_in_at,
  created_at,
  updated_at
)
SELECT
  u.id,
  NULLIF(BTRIM(COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), ''),
  LOWER(u.email),
  NULLIF(BTRIM(COALESCE(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture', '')), ''),
  COALESCE(NULLIF(u.raw_app_meta_data ->> 'provider', ''), 'email'),
  (u.email_confirmed_at IS NOT NULL OR u.confirmed_at IS NOT NULL),
  u.last_sign_in_at,
  COALESCE(u.created_at, NOW()),
  NOW()
FROM auth.users AS u
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- 10. Followers, Web Push Subscriptions & Published Updates
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.followers (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  push_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx
  ON public.push_subscriptions (user_id);

CREATE TABLE IF NOT EXISTS public.updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_url TEXT,
  send_email BOOLEAN NOT NULL DEFAULT FALSE,
  send_push BOOLEAN NOT NULL DEFAULT FALSE,
  emails_sent INTEGER NOT NULL DEFAULT 0,
  pushes_sent INTEGER NOT NULL DEFAULT 0,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS updates_published_idx
  ON public.updates (published_at DESC);

ALTER TABLE public.followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.updates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.followers FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.followers TO authenticated;

REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subscriptions TO authenticated;

REVOKE ALL ON public.updates FROM anon, authenticated;
GRANT SELECT (id, title, body, link_url, published_at, created_at)
  ON public.updates TO anon, authenticated;

DROP POLICY IF EXISTS "Users can manage own follow status" ON public.followers;
CREATE POLICY "Users can manage own follow status"
  ON public.followers
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can manage own push subscriptions"
  ON public.push_subscriptions
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Anyone can read published updates" ON public.updates;
CREATE POLICY "Anyone can read published updates"
  ON public.updates
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP TRIGGER IF EXISTS followers_set_updated_at ON public.followers;
CREATE TRIGGER followers_set_updated_at
  BEFORE UPDATE ON public.followers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_profile_updated_at();

DROP TRIGGER IF EXISTS push_subscriptions_set_updated_at ON public.push_subscriptions;
CREATE TRIGGER push_subscriptions_set_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_profile_updated_at();
