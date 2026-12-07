/**
 * Players log in with a username. Supabase Auth needs an e-mail, so each username maps to a
 * synthetic address on a domain nobody receives mail for. Keep in sync with the
 * `admin-users` Edge Function and the `profiles.username` check in the migrations.
 */
export const EMAIL_DOMAIN = 'noites-ermas.local';
export const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{1,30}[a-z0-9]$/;
export const MIN_PASSWORD_LENGTH = 8;

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return USERNAME_RE.test(username);
}

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@${EMAIL_DOMAIN}`;
}
