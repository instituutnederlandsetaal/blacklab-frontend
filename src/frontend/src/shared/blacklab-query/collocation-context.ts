/** A symmetric token window has a single canonical spelling. */
export function tokenWindow(before: number, after = before) {
	return before === after ? before : `${before}:${after}`;
}

export function parseCollocationContext(value: string) {
	const input = value.trim();
	if (/^\d+(?::\d+)?$/.test(input)) {
		const [before, after = before] = input.split(':').map(Number);
		return Number.isSafeInteger(before) && Number.isSafeInteger(after) ? tokenWindow(before, after) : null;
	}
	return /^\w+$/.test(input) ? input : null;
}

export function isTagContext(context: number | string | null | undefined) {
	return typeof context === 'string' && !/^\d+(?::\d+)?$/.test(context);
}
