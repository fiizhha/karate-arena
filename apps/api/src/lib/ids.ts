import { randomBytes, randomUUID, createHash } from 'node:crypto';

export function newId(): string {
  return randomUUID();
}

export function newToken(bytes = 32): string {
  return `dev_${randomBytes(bytes).toString('base64url')}`;
}

/** Secret token for competition invitation links (`/undangan/:token`). */
export function newInvitationToken(): string {
  return randomBytes(24).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function pairingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(6);
  return Array.from(bytes)
    .map((byte) => alphabet[byte % alphabet.length])
    .join('');
}

export function shortSlug(value: string): string {
  return `${value.slice(0, 6)}-${randomBytes(2).toString('hex')}`;
}
