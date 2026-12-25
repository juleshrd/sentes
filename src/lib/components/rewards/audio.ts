let ctx: AudioContext | null = null;

export const audioContext = () => ctx;

export function unlock() {
	try {
		ctx ??= new AudioContext();
		void ctx.resume();
	} catch {
		ctx = null;
	}
}
