/**
 * What a tab looks like while the runner waits for a page: the tapped tab lights up
 * as soon as the navigation starts (`to` is the destination, `path` the page still
 * shown), and `aria-current` keeps describing the page really on screen.
 */
export function tabState(
	path: string,
	to: string,
	href: string,
	also?: RegExp
): { lit: boolean; pending: boolean; current: 'page' | 'true' | undefined } {
	const lit = to === href || (also?.test(to) ?? false);
	return {
		lit,
		pending: lit && to !== path,
		current: path === href ? 'page' : also?.test(path) ? 'true' : undefined
	};
}
