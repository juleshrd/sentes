export const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024;
export const MAX_FIT_BYTES = 16 * 1024 * 1024;
export const MAX_JSON_BYTES = 4 * 1024 * 1024;
export const MAX_COROS_RESPONSE_BYTES = 24 * 1024 * 1024;
export const MAX_SAMPLES = 250_000;

export class FileLimitError extends Error {}

export async function readLimited(response: Response, max: number): Promise<Uint8Array> {
	const declared = Number(response.headers.get('content-length'));
	if (Number.isFinite(declared) && declared > max) {
		await response.body?.cancel();
		throw new FileLimitError(`Response exceeds ${max} bytes`);
	}
	if (!response.body) {
		const bytes = new Uint8Array(await response.arrayBuffer());
		if (bytes.length > max) throw new FileLimitError(`Response exceeds ${max} bytes`);
		return bytes;
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > max) throw new FileLimitError(`Response exceeds ${max} bytes`);
			chunks.push(value);
		}
	} catch (error) {
		await reader.cancel().catch(() => {});
		throw error;
	}
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

export async function readLimitedText(response: Response, max: number): Promise<string> {
	return new TextDecoder().decode(await readLimited(response, max));
}

export function decodeBase64Limited(value: string, max: number): Uint8Array {
	if (value.length > Math.ceil(max / 3) * 4 + 4) throw new FileLimitError(`Response exceeds ${max} bytes`);
	const bytes = Buffer.from(value, 'base64');
	if (bytes.length > max) throw new FileLimitError(`Response exceeds ${max} bytes`);
	return bytes;
}
