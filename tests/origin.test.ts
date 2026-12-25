import { afterEach, describe, expect, it, vi } from 'vitest';
import { configuredOrigin, isSecureOrigin, originProblem, publicOrigin } from '#lib/server/origin.js';

afterEach(() => vi.unstubAllEnvs());

describe('public origin', () => {
	it('prefers the configured origin over the request host', () => {
		vi.stubEnv('ORIGIN', 'https://sentes.example');
		const fallback = new URL('http://attacker.example');
		expect(publicOrigin(fallback)).toBe('https://sentes.example');
		expect(configuredOrigin()).toBe('https://sentes.example');
		expect(isSecureOrigin(fallback)).toBe(true);
	});

	it('uses the request origin only when no valid origin is configured', () => {
		vi.stubEnv('ORIGIN', 'not a URL');
		const fallback = new URL('http://localhost:5173');
		expect(publicOrigin(fallback)).toBe('http://localhost:5173');
		expect(isSecureOrigin(fallback)).toBe(false);
	});
});

describe('startup origin checks', () => {
	it('requires a valid origin in production', () => {
		expect(originProblem({ NODE_ENV: 'production' })).toBeDefined();
		expect(originProblem({ NODE_ENV: 'production', ORIGIN: 'file:///tmp/sentes' })).toBeDefined();
		expect(originProblem({ NODE_ENV: 'production', ORIGIN: 'https://sentes.example' })).toBeUndefined();
		expect(originProblem({ NODE_ENV: 'production', ORIGIN: 'http://sentes.example' })).toBeDefined();
		expect(originProblem({ NODE_ENV: 'production', ORIGIN: 'http://localhost:3000' })).toBeUndefined();
	});

	it('allows demo mode only on a local origin', () => {
		expect(originProblem({ DEMO: '1', ORIGIN: 'https://sentes.example' })).toBeDefined();
		expect(originProblem({ DEMO: '1', ORIGIN: 'http://localhost:3000' })).toBeUndefined();
		expect(originProblem({ DEMO: '1', ORIGIN: 'http://127.0.0.1:3000' })).toBeUndefined();
	});
});
