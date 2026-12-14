-- =============================================================================
-- 0003: Email OTP Verification, Password Hash, and Owner/Notification Policies
-- =============================================================================

-- 1. Add password_hash column to public.profiles for manual email/password auth
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS password_hash TEXT;

-- Ensure password_hash is never readable or writable by browser roles
REVOKE SELECT (password_hash), UPDATE (password_hash)
  ON public.profiles FROM anon, authenticated;

-- 2. Create email_otps table for Resend 6-digit OTP verification & password reset
CREATE TABLE IF NOT EXISTS public.email_otps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('signup_verify', 'password_reset')),
  otp_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS email_otps_lookup_idx
  ON public.email_otps (email, purpose, created_at DESC);

ALTER TABLE public.email_otps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_otps FROM anon, authenticated;

-- 3. Partial indexes for owner lookups and unread notification counts
CREATE INDEX IF NOT EXISTS profiles_owner_role_idx
  ON public.profiles (role)
  WHERE role = 'owner';

CREATE INDEX IF NOT EXISTS notifications_user_unread_idx
  ON public.notifications (user_id, created_at DESC)
  WHERE is_read = FALSE;

-- 4. Allow authenticated users to delete their own notifications
GRANT DELETE ON public.notifications TO authenticated;

DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
CREATE POLICY "Users can delete own notifications"
  ON public.notifications
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 5. Allow authenticated owners (profiles.role = 'owner') to manage public.updates via RLS
GRANT INSERT (title, body, link_url, send_email, send_push, published_at)
  ON public.updates TO authenticated;
GRANT UPDATE (title, body, link_url, send_email, send_push, emails_sent, pushes_sent, published_at)
  ON public.updates TO authenticated;
GRANT DELETE ON public.updates TO authenticated;

DROP POLICY IF EXISTS "Owners can insert updates" ON public.updates;
CREATE POLICY "Owners can insert updates"
  ON public.updates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = auth.uid()
        AND p.role = 'owner'
    )
  );

DROP POLICY IF EXISTS "Owners can update updates" ON public.updates;
CREATE POLICY "Owners can update updates"
  ON public.updates
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = auth.uid()
        AND p.role = 'owner'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = auth.uid()
        AND p.role = 'owner'
    )
  );

DROP POLICY IF EXISTS "Owners can delete updates" ON public.updates;
CREATE POLICY "Owners can delete updates"
  ON public.updates
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = auth.uid()
        AND p.role = 'owner'
    )
  );
