import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claimPassword, checkPassword, setPassword, setupCode } from '#lib/server/auth.js';
import { getSetting, resetForTests } from '#lib/server/db.js';
import { clearRateLimits, isRateLimited, visitor } from '#lib/server/rate-limit.js';

beforeEach(() => {
	resetForTests();
	clearRateLimits();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime('2030-01-01T00:00:00Z');
	vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('password throttling', () => {
	it('locks one client without locking the owner out from another address', async () => {
		await setPassword('correct horse');
		for (let i = 0; i < 8; i++) expect(await checkPassword('wrong', 'attacker')).toBe('wrong');
		expect(await checkPassword('wrong', 'attacker')).toBe('locked');
		expect(await checkPassword('correct horse', 'owner')).toBe('ok');
	});

	it('clears only the successful client bucket', async () => {
		await setPassword('correct horse');
		for (let i = 0; i < 7; i++) await checkPassword('wrong', 'owner');
		expect(await checkPassword('correct horse', 'owner')).toBe('ok');
		expect(await checkPassword('wrong', 'owner')).toBe('wrong');
	});
});

describe('installation', () => {
	it('claims an instance only once and removes the setup code', async () => {
		setupCode();
		expect(await claimPassword('first password')).toBe(true);
		expect(await claimPassword('second password')).toBe(false);
		expect(getSetting('setup_code')).toBeUndefined();
		expect(await checkPassword('first password', 'owner')).toBe('ok');
		expect(await checkPassword('second password', 'other')).toBe('wrong');
	});
});

describe('rate limits', () => {
	it('opens a fresh bucket after the window', () => {
		expect(isRateLimited('key', 2, 1000, 0)).toBe(false);
		expect(isRateLimited('key', 2, 1000, 0)).toBe(false);
		expect(isRateLimited('key', 2, 1000, 0)).toBe(true);
		expect(isRateLimited('key', 2, 1000, 1001)).toBe(false);
	});

	it('counts one IPv6 network as one visitor, and copes with a missing address', () => {
		const from = (address: string) => visitor({ getClientAddress: () => address });
		expect(from('203.0.113.7')).toBe('203.0.113.7');
		expect(from('2001:db8:0:1::5')).toBe(from('2001:0db8:0:1:ffff:1:2:3'));
		expect(from('2001:db8:0:1::5')).not.toBe(from('2001:db8:0:2::5'));
		expect(from('::1')).toBe('0:0:0:0');
		expect(visitor({ getClientAddress: () => { throw new Error('no header'); } })).toBe('unknown');
	});
});
