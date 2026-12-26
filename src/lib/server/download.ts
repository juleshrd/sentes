/** Fetches a file from an address someone gave, without ever reaching what is private around the server. */
import { lookup } from 'node:dns';
import { get } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const PRIVATE = new BlockList();
for (const [net, bits] of [
	['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
	['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]
] as const) PRIVATE.addSubnet(net, bits, 'ipv4');
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet('2000::', 3, 'ipv6');
// Addresses that carry an IPv4 one inside, private or not.
for (const [net, bits] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]] as const) PRIVATE.addSubnet(net, bits, 'ipv6');

export function isPublic(address: string): boolean {
	const family = isIP(address);
	if (family === 4) return !PRIVATE.check(address, 'ipv4');
	return family === 6 && PUBLIC_V6.check(address, 'ipv6') && !PRIVATE.check(address, 'ipv6');
}

export class DownloadError extends Error {}

/** Checked at the moment of connecting, so that a name cannot answer differently the second time. */
const publicLookup: LookupFunction = (host, options, done) => {
	lookup(host, { ...options, all: true }, (error, found) => {
		if (error) return done(error, []);
		const safe = found.filter(({ address }) => isPublic(address));
		if (!safe.length) return done(new DownloadError('This address is not on the public internet.'), []);
		if (options.all) done(null, safe);
		else done(null, safe[0].address, safe[0].family);
	});
};

const TIMEOUT_MS = 20_000;
const REDIRECTS = 4;

export function checkAddress(address: string): URL {
	const url = URL.canParse(address) ? new URL(address) : null;
	if (url?.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new DownloadError('Give a full https address.');
	// Names are checked when they are looked up, but a bare IP address never is.
	const host = url.hostname.replace(/^\[|\]$/g, '');
	if (isIP(host) && !isPublic(host)) throw new DownloadError('This address is not on the public internet.');
	return url;
}

export async function download(address: string, maxBytes: number): Promise<Uint8Array> {
	const signal = AbortSignal.timeout(TIMEOUT_MS);
	let url = checkAddress(address);
	for (let i = 0; i <= REDIRECTS; i++) {
		const answer = await ask(url, maxBytes, signal);
		if (answer instanceof Uint8Array) return answer;
		url = checkAddress(new URL(answer, url).href);
	}
	throw new DownloadError('This address redirects too many times.');
}

/** The file, or the address to go to instead. */
function ask(url: URL, maxBytes: number, signal: AbortSignal): Promise<Uint8Array | string> {
	return new Promise((resolve, reject) => {
		const request = get(url, { lookup: publicLookup, signal, agent: false, headers: { 'User-Agent': 'Sentes', Accept: 'application/gpx+xml, application/xml, */*' } }, (response) => {
			const { statusCode = 0, headers } = response;
			const stop = (message: string) => {
				reject(new DownloadError(message));
				request.destroy();
			};
			if (statusCode >= 300 && statusCode < 400 && headers.location) {
				resolve(headers.location);
				return void request.destroy();
			}
			if (statusCode !== 200) return stop(`This address answered with an error (${statusCode}).`);
			const chunks: Buffer[] = [];
			let size = 0;
			response.on('data', (chunk: Buffer) => {
				if ((size += chunk.length) > maxBytes) return stop('This file is too big.');
				chunks.push(chunk);
			});
			response.on('end', () => resolve(Buffer.concat(chunks)));
			response.on('error', reject);
		});
		request.on('error', (error) => reject(error instanceof DownloadError ? error : new DownloadError(signal.aborted ? 'This address took too long to answer.' : 'This address could not be reached.')));
	});
}
