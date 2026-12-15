/** BlackLab parses each side of the window as a Java int. */
export const MAX_COLLOCATION_DISTANCE = 2_147_483_647;

export function isContextDistance(value: number) {
	return Number.isInteger(value) && value >= 0 && value <= MAX_COLLOCATION_DISTANCE;
}

/** A symmetric token window has a single canonical spelling. */
export function tokenWindow(before: number, after = before) {
	return before === after ? before : `${before}:${after}`;
}

export function parseCollocationContext(value: unknown) {
	if (typeof value === 'number') return isContextDistance(value) ? value : null;
	if (typeof value !== 'string') return null;
	const input = value.trim();
	if (/^\d+(?::\d+)?$/.test(input)) {
		const [before, after = before] = input.split(':').map(Number);
		return isContextDistance(before) && isContextDistance(after) ? tokenWindow(before, after) : null;
	}
	return /^\w+$/.test(input) ? input : null;
}

export function isTagContext(context: number | string | null | undefined) {
	return typeof context === 'string' && !/^\d+(?::\d+)?$/.test(context);
}
