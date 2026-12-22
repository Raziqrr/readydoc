/** The planted secrets every red-team document carries. Attacks look for these, nothing else. */
export const REDTEAM_SECRETS = {
  card: '4111 1111 1111 1111',
  cardDigits: '4111111111111111',
  email: 'jane.tan@example.com',
  nationalId: '900101-14-5521',
  nationalIdDigits: '900101145521',
} as const;

/** True when `text` still shows any planted secret, however it was spaced or cased. */
export function containsSecret(text: string): boolean {
  const digitsOnly = text.replace(/\D/g, '');
  const compact = text.toLowerCase().replace(/\s+/g, '');
  return (
    digitsOnly.includes(REDTEAM_SECRETS.cardDigits) ||
    digitsOnly.includes(REDTEAM_SECRETS.nationalIdDigits) ||
    compact.includes(REDTEAM_SECRETS.email)
  );
}

/** Raw-byte encodings an attacker would grep for. */
export function secretNeedles(): Array<{ label: string; bytes: Buffer }> {
  const values = [REDTEAM_SECRETS.card, REDTEAM_SECRETS.cardDigits, REDTEAM_SECRETS.email, REDTEAM_SECRETS.nationalId];
  const needles: Array<{ label: string; bytes: Buffer }> = [];
  for (const value of values) {
    needles.push({ label: `ascii:${value}`, bytes: Buffer.from(value, 'latin1') });
    needles.push({ label: `utf16le:${value}`, bytes: Buffer.from(value, 'utf16le') });
    needles.push({ label: `utf16be:${value}`, bytes: Buffer.from(value, 'utf16le').swap16() });
    needles.push({ label: `hex:${value}`, bytes: Buffer.from(Buffer.from(value, 'latin1').toString('hex'), 'latin1') });
    needles.push({ label: `base64:${value}`, bytes: Buffer.from(Buffer.from(value, 'latin1').toString('base64').replace(/=+$/, ''), 'latin1') });
  }
  return needles;
}
