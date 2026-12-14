export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const FULL_NAME_MIN_LENGTH = 2;
export const FULL_NAME_MAX_LENGTH = 80;

const EMAIL_PATTERN =
  /^[^\s@<>(),;:]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export interface PasswordPolicyResult {
  valid: boolean;
  checks: {
    minLength: boolean;
    maxLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSpecial: boolean;
  };
  error: string | null;
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validateEmail(value: string): string | null {
  const email = normalizeEmail(value);
  if (!email) {
    return "Email address is required.";
  }
  if (email.length > 254 || email.includes("..") || !EMAIL_PATTERN.test(email)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function sanitizeFullName(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function validateFullName(value: string): string | null {
  const name = sanitizeFullName(value);
  if (!name) {
    return "Full name is required.";
  }
  if (name.length < FULL_NAME_MIN_LENGTH) {
    return `Full name must be at least ${FULL_NAME_MIN_LENGTH} characters.`;
  }
  if (name.length > FULL_NAME_MAX_LENGTH) {
    return `Full name must be ${FULL_NAME_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function evaluatePasswordPolicy(password: string): PasswordPolicyResult {
  const checks = {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    maxLength: password.length <= PASSWORD_MAX_LENGTH,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };

  let error: string | null = null;
  if (!checks.minLength) {
    error = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  } else if (!checks.maxLength) {
    error = `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`;
  } else if (!checks.hasUpper || !checks.hasLower || !checks.hasNumber || !checks.hasSpecial) {
    error =
      "Password must include uppercase, lowercase, a number, and a special character.";
  }

  return {
    valid: error === null,
    checks,
    error,
  };
}

export function validateAvatarUrl(value: string): {
  value: string | null;
  error: string | null;
} {
  const trimmed = value.trim();
  if (!trimmed) {
    return { value: null, error: null };
  }
  if (trimmed.length > 500) {
    return { value: null, error: "Avatar URL must be 500 characters or fewer." };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return { value: null, error: "Avatar URL must use https://." };
    }
    if (parsed.username || parsed.password) {
      return { value: null, error: "Avatar URL must not contain credentials." };
    }
    return { value: parsed.toString(), error: null };
  } catch {
    return { value: null, error: "Enter a valid https:// avatar URL." };
  }
}

const DISALLOWED_NEXT_PREFIXES = [
  "/signin",
  "/signup",
  "/forgot-password",
  "/auth/",
];

/**
 * Prevents open redirects by accepting only clean relative paths.
 */
export function getSafeNextPath(
  candidate: string | null | undefined,
  fallback = "/account",
): string {
  if (!candidate || typeof candidate !== "string") {
    return fallback;
  }

  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://local.invalid");
    if (parsed.origin !== "https://local.invalid") {
      return fallback;
    }

    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (
      DISALLOWED_NEXT_PREFIXES.some((prefix) =>
        parsed.pathname.startsWith(prefix),
      )
    ) {
      return fallback;
    }

    return normalized;
  } catch {
    return fallback;
  }
}
