export type UserRole = "user" | "owner";

export interface Profile {
  id: string;
  google_id?: string | null;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  provider: string | null;
  role: UserRole;
  email_verified?: boolean;
  last_sign_in_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

export interface FollowPreferences {
  following: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  hasPushSubscription: boolean;
  followerCount: number;
}

export interface PortfolioUpdate {
  id: string;
  title: string;
  body: string;
  link_url: string | null;
  send_email?: boolean;
  send_push?: boolean;
  emails_sent?: number;
  pushes_sent?: number;
  published_at: string;
  created_at: string;
}

export interface AuthUserSummary {
  id: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
  provider: string;
  createdAt: string;
}
