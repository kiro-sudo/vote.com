const FALLBACK_SUPPORT_TELEGRAM = 'VoteComSupport';
const TELEGRAM_USERNAME_REGEX = /^[a-zA-Z0-9_]{5,32}$/;

/**
 * Normalizes a Telegram username or t.me link into a bare handle without leading '@'.
 * Returns '' if empty or invalid.
 */
export function normalizeTelegramUsername(raw?: string | null): string {
  if (!raw) return '';
  let value = raw.trim();
  if (!value) return '';

  value = value
    .replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '')
    .replace(/^(t\.me|telegram\.me)\//i, '')
    .split(/[?#]/)[0]
    .replace(/\/+$/, '')
    .replace(/^@+/, '')
    .trim();

  if (!TELEGRAM_USERNAME_REGEX.test(value)) {
    return '';
  }
  return value;
}

export function isValidTelegramUsernameInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return normalizeTelegramUsername(trimmed).length > 0;
}

export const DEFAULT_SUPPORT_TELEGRAM =
  normalizeTelegramUsername(process.env.NEXT_PUBLIC_SUPPORT_TELEGRAM) ||
  FALLBACK_SUPPORT_TELEGRAM;

export interface TelegramSupportInfo {
  username: string;
  handle: string;
  url: string;
}

export function resolveTelegramSupport(customTelegram?: string | null): TelegramSupportInfo {
  const username =
    normalizeTelegramUsername(customTelegram) ||
    DEFAULT_SUPPORT_TELEGRAM ||
    FALLBACK_SUPPORT_TELEGRAM;

  return {
    username,
    handle: `@${username}`,
    url: `https://t.me/${username}`,
  };
}
