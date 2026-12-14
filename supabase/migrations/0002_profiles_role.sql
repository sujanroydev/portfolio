-- 1. Add role column
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';

-- 2. Add role validation constraint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_role_check'
  ) THEN
    ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('user', 'owner'));
  END IF;
END $$;

-- 3. Update SELECT permissions
GRANT SELECT (
  id,
  google_id,
  full_name,
  email,
  avatar_url,
  provider,
  role,
  email_verified,
  last_sign_in_at,
  created_at,
  updated_at
)
ON public.profiles TO authenticated;