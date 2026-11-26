/** Account shapes of the API (`app/schemas/user.py`, `app/schemas/auth.py`). */

export interface User {
  id: string;
  email: string;
  full_name: string;
  timezone: string;
  email_verified: boolean;
  /** True after an administrator created the account or reset its password. */
  must_change_password?: boolean;
  /** Signs in with a code from an authenticator app after the password. */
  two_factor_enabled?: boolean;
  created_at: string;
  /** When the profile picture was set; null when the person has none. */
  avatar_updated_at?: string | null;
}

export interface Session {
  id: string;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  last_used_at: string | null;
  is_current: boolean;
}

/** Response data of POST /auth/login and POST /auth/refresh. */
export interface AuthPayload {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: User;
}

/** The password was right and the account uses two-factor sign-in: no session yet. */
export interface TwoFactorChallenge {
  requires_two_factor: true;
  /** Sent back with the code to `POST /auth/2fa/validate`. */
  challenge_token: string;
  /** Seconds the challenge stays valid. */
  expires_in: number;
}

/** What `POST /auth/login` answers. */
export type LoginResult = AuthPayload | TwoFactorChallenge;

export function isTwoFactorChallenge(result: LoginResult): result is TwoFactorChallenge {
  return 'requires_two_factor' in result && result.requires_two_factor;
}

/** A pending two-factor set-up: shown once, confirmed with a first code. */
export interface TwoFactorSetup {
  /** Base32 secret for typing into the authenticator app. */
  secret: string;
  /** `otpauth://totp/...` URI, shown as a QR code. */
  otpauth_uri: string;
}
