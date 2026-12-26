import {
	createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual
} from 'node:crypto';
import { promisify } from 'node:util';

export const token = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');

export function safeEqual(a: string, b: string): boolean {
	return timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
}

const derive = promisify(scrypt) as (secret: string, salt: string, length: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
	const salt = token();
	return `${salt}.${(await derive(password, salt, 32)).toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [salt, hash] = stored.split('.');
	return safeEqual((await derive(password, salt, 32)).toString('base64url'), hash);
}

/** Secrets kept in the database are encrypted with SENTES_SECRET, so a leaked backup does not expose them. */
function secretKey(): Buffer {
	const secret = process.env.SENTES_SECRET;
	if (!secret || secret.length < 32) throw new Error('SENTES_SECRET must hold at least 32 characters');
	return createHash('sha256').update(secret).digest();
}

export function encrypt(plain: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', secretKey(), iv);
	const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
	return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** Undefined when it was sealed with another SENTES_SECRET, as after restoring a backup without it. */
export function tryDecrypt(sealed: string): string | undefined {
	secretKey();
	try {
		return decrypt(sealed);
	} catch {
		return undefined;
	}
}

export function decrypt(sealed: string): string {
	const raw = Buffer.from(sealed, 'base64url');
	const decipher = createDecipheriv('aes-256-gcm', secretKey(), raw.subarray(0, 12));
	decipher.setAuthTag(raw.subarray(12, 28));
	return decipher.update(raw.subarray(28), undefined, 'utf8') + decipher.final('utf8');
}
