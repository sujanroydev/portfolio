-- =============================================================================
-- Supabase Authentication & Profiles Schema Migration
-- =============================================================================

-- 1. Profiles table linked 1:1 to auth.users
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  email TEXT,
  avatar_url TEXT,
  provider TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS profiles_email_idx ON public.profiles (email);

-- 2. Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Restrict direct table privileges to prevent column tampering / privilege escalation
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, full_name, email, avatar_url, provider, created_at, updated_at)
  ON public.profiles TO authenticated;
GRANT UPDATE (full_name, avatar_url, updated_at)
  ON public.profiles TO authenticated;

-- 3. RLS policies: users can only read and update their own profile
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

-- 4. Automatically maintain updated_at on profile updates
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

-- 5. Automatically create a profile when a user registers in auth.users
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

  INSERT INTO public.profiles (
    id,
    full_name,
    email,
    avatar_url,
    provider,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    extracted_name,
    NEW.email,
    extracted_avatar,
    extracted_provider,
    COALESCE(NEW.created_at, NOW()),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    provider = EXCLUDED.provider,
    full_name = COALESCE(public.profiles.full_name, EXCLUDED.full_name),
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url),
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 6. Keep profile metadata synchronized when auth.users is updated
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

  UPDATE public.profiles
  SET
    email = NEW.email,
    provider = extracted_provider,
    full_name = COALESCE(extracted_name, public.profiles.full_name),
    avatar_url = CASE
      WHEN NEW.raw_user_meta_data ? 'avatar_url' THEN extracted_avatar
      ELSE COALESCE(extracted_avatar, public.profiles.avatar_url)
    END,
    updated_at = NOW()
  WHERE id = NEW.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF email, raw_user_meta_data, raw_app_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_updated();

-- 7. Backfill profiles for any pre-existing auth.users rows
INSERT INTO public.profiles (
  id,
  full_name,
  email,
  avatar_url,
  provider,
  created_at,
  updated_at
)
SELECT
  u.id,
  NULLIF(BTRIM(COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), ''),
  u.email,
  NULLIF(BTRIM(COALESCE(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture', '')), ''),
  COALESCE(NULLIF(u.raw_app_meta_data ->> 'provider', ''), 'email'),
  COALESCE(u.created_at, NOW()),
  NOW()
FROM auth.users AS u
ON CONFLICT (id) DO NOTHING;
