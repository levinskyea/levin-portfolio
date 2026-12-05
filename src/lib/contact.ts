export const CONTACT_EMAIL = "levinskyebenatiro@gmail.com";

/**
 * Build a `mailto:` URL to CONTACT_EMAIL with a URI-encoded subject and body.
 * Line breaks use CRLF as RFC 6068 recommends.
 */
export function buildMailto(name: string, email: string, message: string): string {
  const subject = `Portfolio contact from ${name}`;
  const body = `Name: ${name}\r\nEmail: ${email}\r\n\r\n${message}`;
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
