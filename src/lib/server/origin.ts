function parseOrigin(value: string | undefined): URL | undefined {
	if (!value || !URL.canParse(value)) return undefined;
	const url = new URL(value);
	return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined;
}

export const configuredURL = () => parseOrigin(process.env.ORIGIN);
export const configuredOrigin = () => configuredURL()?.origin;
export const publicOrigin = (fallback: URL) => (configuredURL() ?? fallback).origin;
export const isSecureOrigin = (fallback: URL) => (configuredURL() ?? fallback).protocol === 'https:';
export const isLocalHostname = (hostname: string) => hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

export function originProblem(env: { ORIGIN?: string; NODE_ENV?: string; DEMO?: string } = process.env): string | undefined {
	const home = parseOrigin(env.ORIGIN);
	if (env.NODE_ENV === 'production' && !home) return 'ORIGIN must be a valid public HTTP(S) URL in production';
	if (env.NODE_ENV === 'production' && home && home.protocol !== 'https:' && !isLocalHostname(home.hostname)) return 'ORIGIN must use HTTPS on a public origin';
	if (env.DEMO === '1' && home && !isLocalHostname(home.hostname)) return 'DEMO=1 is only allowed on a local origin';
	return undefined;
}
