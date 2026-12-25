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
