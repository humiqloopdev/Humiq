// Encrypts a secret (the Gemini API key) before it is stored. AES-256-GCM with a key derived from a server secret,
// so a copy of the database alone does not reveal the key.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const derive = (secret: string) => createHash('sha256').update(`talentai:llm-key:${secret}`).digest();

export function encryptSecret(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', derive(secret), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}

/** Returns null when the value cannot be decrypted (wrong secret or tampered), never throws. */
export function decryptSecret(blob: string, secret: string): string | null {
  try {
    const [v, iv, tag, data] = blob.split('.');
    if (v !== 'v1') return null;
    const decipher = createDecipheriv('aes-256-gcm', derive(secret), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** "AIza…wxyz" style display: only the last four characters are ever shown. */
export const last4 = (key: string) => key.slice(-4);

/** A Gemini key is a single token of letters, digits, dashes and underscores. Rejects pasted text, spaces and quotes. */
export function looksLikeGeminiKey(key: string): boolean {
  return /^[A-Za-z0-9_-]{20,200}$/.test(key);
}
