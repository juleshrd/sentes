import { isIPv6 } from 'node:net';

const buckets = new Map<string, { count: number; reset: number }>();

export function isRateLimited(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
	if (buckets.size > 1000) {
		for (const [name, bucket] of buckets) {
			if (bucket.reset <= now) buckets.delete(name);
		}
		if (buckets.size > 1000) buckets.delete(buckets.keys().next().value!);
	}
	const current = buckets.get(key);
	if (!current || current.reset <= now) {
		buckets.set(key, { count: 1, reset: now + windowMs });
		return false;
	}
	current.count += 1;
	return current.count > limit;
}

export function clearRateLimit(key: string) {
	buckets.delete(key);
}

export function clearRateLimits() {
	buckets.clear();
}

/**
 * Who is asking, as a key to count by. Behind a proxy that gives no address, everyone shares one.
 * An IPv6 visitor owns a whole /64, so their many addresses count as one.
 */
export function visitor({ getClientAddress }: { getClientAddress: () => string }): string {
	let address: string;
	try {
		address = getClientAddress();
	} catch {
		// ADDRESS_HEADER is set, but this request did not come through the proxy.
		return 'unknown';
	}
	if (!isIPv6(address) || address.includes('.')) return address;
	const [head, tail] = address.split('::');
	const start = head ? head.split(':') : [];
	const end = tail ? tail.split(':') : [];
	const groups = tail === undefined ? start : [...start, ...Array(8 - start.length - end.length).fill('0'), ...end];
	return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':');
}
