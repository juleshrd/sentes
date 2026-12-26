/** Times of day as minutes. Apart from the history screens, whose helpers Today would download for nothing. */

/** Minutes since midnight of the evening before the night, so that 23:30 comes before 00:30. */
export const eveningMinutes = (time: string) => {
	const minutes = toMinutes(time);
	return minutes < 12 * 60 ? minutes + 24 * 60 : minutes;
};
/** The same clock for getting up, always on the day after. */
export const morningMinutes = (time: string) => toMinutes(time) + 24 * 60;
export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export function clockTime(minutes: number): string {
	const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
	return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
