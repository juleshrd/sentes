import { audioContext } from './audio.js';

/**
 * Synthesised sounds: nothing to download, and they work offline. iOS only lets a page make
 * sound after a tap, so call `unlock` from the handler that opens the screen.
 */
const STORAGE_KEY = 'sentes:sound';

export function soundEnabled(): boolean {
	try {
		return localStorage.getItem(STORAGE_KEY) !== 'off';
	} catch {
		return true;
	}
}

export function setSoundEnabled(on: boolean) {
	try {
		localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
	} catch {
		// Private browsing: the choice lasts as long as the page.
	}
}

function tone(freq: number, at: number, duration: number, gain: number, type: OscillatorType = 'sine') {
	const ctx = audioContext();
	if (!ctx) return;
	const osc = ctx.createOscillator();
	const vol = ctx.createGain();
	osc.type = type;
	osc.frequency.value = freq;
	vol.gain.setValueAtTime(0.0001, at);
	vol.gain.exponentialRampToValueAtTime(gain, at + 0.006);
	vol.gain.exponentialRampToValueAtTime(0.0001, at + duration);
	osc.connect(vol).connect(ctx.destination);
	osc.start(at);
	osc.stop(at + duration + 0.02);
}

/** Something falling into place: a short crack of noise, two dry resonances and a low thud. */
export function knock(size = 0.5) {
	const ctx = audioContext();
	if (!ctx || !soundEnabled()) return;
	const now = ctx.currentTime;
	const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 6;
	const noise = ctx.createBufferSource();
	const band = ctx.createBiquadFilter();
	const vol = ctx.createGain();
	noise.buffer = buffer;
	band.type = 'bandpass';
	band.frequency.value = 2600 - size * 1200;
	band.Q.value = 1.2;
	vol.gain.value = 0.7;
	noise.connect(band).connect(vol).connect(ctx.destination);
	noise.start(now);
	tone(980 - size * 320, now, 0.07, 0.22, 'triangle');
	tone(1730 - size * 520, now, 0.045, 0.1);
	tone(130 - size * 45, now, 0.16, 0.4);
}

const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

/** A soft note, one step higher each time. */
export function chime(step: number) {
	const ctx = audioContext();
	if (!ctx || !soundEnabled()) return;
	const freq = SCALE[Math.min(step, SCALE.length - 1)];
	tone(freq, ctx.currentTime, 0.5, 0.12);
	tone(freq * 2, ctx.currentTime, 0.25, 0.03);
}

export function fanfare() {
	const ctx = audioContext();
	if (!ctx || !soundEnabled()) return;
	[0, 2, 3, 5].forEach((step, i) => {
		tone(SCALE[step], ctx.currentTime + i * 0.09, 0.8, 0.12);
		tone(SCALE[step] / 2, ctx.currentTime + i * 0.09, 0.8, 0.07, 'triangle');
	});
}
