/**
 * What running Kohaat on one's own machine needs and nobody has set: a fresh
 * checkout can then log in without a settings file.
 */
export function localSettings(env: Record<string, string | undefined>): Record<string, string> {
  const added: Record<string, string> = {};
  const unset = (...names: string[]) => names.every((name) => !env[name]);
  // Settings for the real Google or a real mail service are never overruled by a stand-in.
  if (unset("GOOGLE_FAKE_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")) added.GOOGLE_FAKE_URL = "http://127.0.0.1:8790";
  if (unset("MAIL_FAKE", "SMTP_URL")) added.MAIL_FAKE = "console";
  if (unset("ADMIN_EMAIL")) added.ADMIN_EMAIL = "admin@example.com";
  if (unset("CONTACT_EMAIL")) added.CONTACT_EMAIL = "kontakt@example.com";
  return added;
}
