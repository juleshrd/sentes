/**
 * A tab lights up as soon as it is tapped (`to` is where the runner is going), while `aria-current` keeps
 * describing the page really on screen (`path`). `also`: the screens that belong to the tab.
 */
export const tabState = (path: string, to: string, href: string, also?: RegExp) => ({
	lit: to === href || !!also?.test(to),
	current: path === href ? ('page' as const) : also?.test(path) ? ('true' as const) : undefined
});
