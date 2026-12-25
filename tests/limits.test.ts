import { describe, expect, it } from 'vitest';
import { decodeBase64Limited, FileLimitError, readLimited, readLimitedText } from '#lib/server/watch/limits.js';
import { exportSchema, MAX_IMPORT_BYTES } from '#lib/server/transfer.js';

describe('download limits', () => {
	it('reads a response within the limit', async () => {
		expect(await readLimitedText(new Response('1234'), 4)).toBe('1234');
	});

	it('refuses a streamed response beyond the limit', async () => {
		await expect(readLimited(new Response('12345'), 4)).rejects.toThrow(FileLimitError);
	});

	it('refuses a declared response beyond the limit', async () => {
		const response = new Response('1234', { headers: { 'Content-Length': '5' } });
		await expect(readLimited(response, 4)).rejects.toThrow(FileLimitError);
	});

	it('checks base64 both before and after decoding', () => {
		expect(decodeBase64Limited(Buffer.from('1234').toString('base64'), 4)).toEqual(Buffer.from('1234'));
		expect(() => decodeBase64Limited(Buffer.from('12345').toString('base64'), 4)).toThrow(FileLimitError);
		expect(() => decodeBase64Limited('A'.repeat(100), 4)).toThrow(FileLimitError);
	});
});

describe('import limits', () => {
	it('bounds the file size and collection counts', () => {
		expect(MAX_IMPORT_BYTES).toBe(4 * 1024 * 1024);
		const facts = Array.from({ length: 1001 }, () => ({ kind: 'life', text: 'Fact' }));
		expect(exportSchema.safeParse({ sentes: 1, facts }).success).toBe(false);
		expect(exportSchema.safeParse({ sentes: 1, facts: facts.slice(0, 1000) }).success).toBe(true);
	});
});
