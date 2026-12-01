// frontend/src/lib/authErrors.mts
import type { SupabaseAuthErrorLike, SupabaseUserLike } from '../vite-env';

export const ALLOWED_PASSWORD_SYMBOLS = '! @ # $ % ^ & * ( ) _ + - = [ ] { } ; : , . ? / ~';
export const DEFAULT_WEB_ORIGIN = 'https://ulevelp-d5ympfsmfq-du.a.run.app';

export type AuthValidationError =
  | 'EMAIL_REQUIRED'
  | 'EMAIL_INVALID'
  | 'PASSWORD_REQUIRED'
  | 'PASSWORD_TOO_SHORT'
  | 'PASSWORD_TOO_LONG'
  | 'PASSWORD_NEED_ALNUM'
  | 'PASSWORD_MISMATCH';

export type PasswordStrengthLevel = 'empty' | 'weak' | 'fair' | 'strong';

export interface PasswordStrengthResult {
  level: PasswordStrengthLevel;
  hasLength: boolean;
  hasLetterAndNumber: boolean;
  hasSymbol: boolean;
  hasMixedCase: boolean;
}

export type MappedAuthErrorCode =
  | 'EMAIL_NOT_CONFIRMED'
  | 'EMAIL_ALREADY_REGISTERED'
  | 'INVALID_CREDENTIALS'
  | 'RATE_LIMITED'
  | 'WEAK_PASSWORD'
  | 'SAME_PASSWORD'
  | 'INVALID_EMAIL'
  | 'EMAIL_AUTH_DISABLED'
  | 'LINK_EXPIRED'
  | 'LINKING_DISABLED'
  | 'UNKNOWN';

export interface MappedAuthError {
  code: MappedAuthErrorCode;
  i18nKey: string;
  canResend: boolean;
  suggestLink: boolean;
}

export type EmailRedirectKind = 'signup' | 'recovery' | 'link_password' | 'link_google';

export interface EmailRedirectOptions {
  isNative: boolean;
  locationOrigin: string;
  apiBaseUrl?: string;
}

const PASSWORD_SYMBOL_RE = /[!@#$%^&*()_+\-=[\]{};:,.?/~]/;

export function normalizeEmail(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function validateEmail(raw: string): AuthValidationError | null {
  const normalized = normalizeEmail(raw);
  if (!normalized) return 'EMAIL_REQUIRED';
  if (normalized.length > 254) return 'EMAIL_INVALID';
  if (/\s/.test(normalized)) return 'EMAIL_INVALID';
  const parts = normalized.split('@');
  if (parts.length !== 2) return 'EMAIL_INVALID';
  const [local, domain] = parts;
  if (!local || !domain) return 'EMAIL_INVALID';
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return 'EMAIL_INVALID';
  }
  return null;
}

export function evaluatePasswordStrength(raw: string): PasswordStrengthResult {
  const value = String(raw ?? '');
  const hasLength = value.length >= 8 && value.length <= 72;
  const hasLetterAndNumber = /[A-Za-z]/.test(value) && /[0-9]/.test(value);
  const hasSymbol = PASSWORD_SYMBOL_RE.test(value);
  const hasMixedCase = /[a-z]/.test(value) && /[A-Z]/.test(value);

  let level: PasswordStrengthLevel;
  if (value.length === 0) {
    level = 'empty';
  } else if (!hasLength || !hasLetterAndNumber) {
    level = 'weak';
  } else if ((value.length >= 10 && hasSymbol) || (value.length >= 12 && hasMixedCase)) {
    level = 'strong';
  } else {
    level = 'fair';
  }

  return {
    level,
    hasLength,
    hasLetterAndNumber,
    hasSymbol,
    hasMixedCase,
  };
}

export function validatePassword(raw: string, mode: 'signin' | 'signup'): AuthValidationError | null {
  const value = String(raw ?? '');
  if (mode === 'signin') {
    return value.length === 0 ? 'PASSWORD_REQUIRED' : null;
  }
  if (value.length < 8) return 'PASSWORD_TOO_SHORT';
  if (value.length > 72) return 'PASSWORD_TOO_LONG';
  if (!(/[A-Za-z]/.test(value) && /[0-9]/.test(value))) return 'PASSWORD_NEED_ALNUM';
  return null;
}

export function validatePasswordConfirm(pw: string, confirm: string): AuthValidationError | null {
  return String(pw ?? '') !== String(confirm ?? '') ? 'PASSWORD_MISMATCH' : null;
}

export function getLinkedProviders(user: SupabaseUserLike | null | undefined): { email: boolean; google: boolean } {
  let email = false;
  let google = false;
  const identities = Array.isArray(user?.identities) ? user.identities : [];
  for (const item of identities) {
    if (item?.provider === 'email') email = true;
    if (item?.provider === 'google') google = true;
  }
  return { email, google };
}

function parseHttpOrigin(raw: string | undefined, requireHttps: boolean): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (requireHttps) {
      if (parsed.protocol !== 'https:') return null;
    } else if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.host) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveEmailRedirectUrl(kind: EmailRedirectKind, opts: EmailRedirectOptions): string {
  const origin = opts.isNative
    ? (parseHttpOrigin(opts.apiBaseUrl, true) || DEFAULT_WEB_ORIGIN)
    : (parseHttpOrigin(opts.locationOrigin, false) || DEFAULT_WEB_ORIGIN);

  if (kind === 'recovery') {
    return `${origin}/settings.html?auth_mode=recovery#account`;
  }
  if (kind === 'link_password') {
    return `${origin}/settings.html?auth_mode=link_password#account`;
  }
  return `${origin}/settings.html#account`;
}

export function mapSupabaseAuthError(error: SupabaseAuthErrorLike | null | undefined): MappedAuthError {
  const code = String(error?.code || '').trim().toLowerCase();
  const message = String(error?.message || '').trim();
  const status = typeof error?.status === 'number' ? error.status : 0;

  if (code === 'email_not_confirmed' || /email not confirmed/i.test(message)) {
    return {
      code: 'EMAIL_NOT_CONFIRMED',
      i18nKey: 'auth.errEmailNotConfirmed',
      canResend: true,
      suggestLink: false,
    };
  }
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    code === 'identity_already_exists'
  ) {
    return {
      code: 'EMAIL_ALREADY_REGISTERED',
      i18nKey: 'auth.errAlreadyRegistered',
      canResend: false,
      suggestLink: true,
    };
  }
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return {
      code: 'INVALID_CREDENTIALS',
      i18nKey: 'auth.errInvalidCredentials',
      canResend: false,
      suggestLink: false,
    };
  }
  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    status === 429 ||
    /rate limit/i.test(message)
  ) {
    return {
      code: 'RATE_LIMITED',
      i18nKey: 'auth.errRateLimited',
      canResend: false,
      suggestLink: false,
    };
  }
  if (code === 'weak_password' || /password.*(short|weak|at least)/i.test(message)) {
    return {
      code: 'WEAK_PASSWORD',
      i18nKey: 'auth.errWeakPassword',
      canResend: false,
      suggestLink: false,
    };
  }
  if (code === 'same_password' || /different from the old password/i.test(message)) {
    return {
      code: 'SAME_PASSWORD',
      i18nKey: 'auth.errSamePassword',
      canResend: false,
      suggestLink: false,
    };
  }
  if (code === 'email_address_invalid' || code === 'validation_failed') {
    return {
      code: 'INVALID_EMAIL',
      i18nKey: 'auth.errEmailInvalid',
      canResend: false,
      suggestLink: false,
    };
  }
  if (code === 'signup_disabled' || code === 'email_provider_disabled') {
    return {
      code: 'EMAIL_AUTH_DISABLED',
      i18nKey: 'auth.errProviderDisabled',
      canResend: false,
      suggestLink: false,
    };
  }
  if (code === 'otp_expired' || code === 'flow_state_expired' || code === 'flow_state_not_found') {
    return {
      code: 'LINK_EXPIRED',
      i18nKey: 'auth.errLinkExpired',
      canResend: false,
      suggestLink: false,
    };
  }
  if (code === 'manual_linking_disabled') {
    return {
      code: 'LINKING_DISABLED',
      i18nKey: 'auth.errLinkingDisabled',
      canResend: false,
      suggestLink: false,
    };
  }
  return {
    code: 'UNKNOWN',
    i18nKey: 'auth.errGeneric',
    canResend: false,
    suggestLink: false,
  };
}
