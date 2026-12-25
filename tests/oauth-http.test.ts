import { beforeEach, describe, expect, it } from 'vitest';
import { OAuthError } from '#lib/server/oauth.js';
import { oauthRateLimited, readOAuthBody } from '#lib/server/oauth-http.js';
import { clearRateLimits } from '#lib/server/rate-limit.js';

beforeEach(clearRateLimits);

describe('OAuth HTTP limits', () => {
	it('reads a small body', async () => {
		expect(await readOAuthBody(new Request('https://sentes.example', { method: 'POST', body: '{}' }), 2)).toBe('{}');
	});

	it('refuses declared and actual bodies beyond the limit', async () => {
		const declared = new Request('https://sentes.example', { method: 'POST', body: '{}', headers: { 'Content-Length': '3' } });
		await expect(readOAuthBody(declared, 2)).rejects.toMatchObject<Partial<OAuthError>>({ status: 413 });
		await expect(readOAuthBody(new Request('https://sentes.example', { method: 'POST', body: 'é' }), 1)).rejects.toMatchObject<Partial<OAuthError>>({ status: 413 });
	});

	it('limits registration and token endpoints independently', () => {
		for (let i = 0; i < 10; i++) expect(oauthRateLimited('register', 'client')).toBe(false);
		expect(oauthRateLimited('register', 'client')).toBe(true);
		expect(oauthRateLimited('token', 'client')).toBe(false);
		expect(oauthRateLimited('register', 'other')).toBe(false);
	});
});
