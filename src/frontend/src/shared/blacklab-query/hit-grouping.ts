/** BlackLab defaults to sensitive matching when the hit property omits its suffix. */
export function serializeHitGrouping(annotation: string, sensitive = false): string {
	return `hit:${annotation}${sensitive ? '' : ':i'}`;
}

export function parseHitGrouping(value: string) {
	const match = /^hit:([^:,]+)(?::([si]))?$/.exec(value);
	if (match) return { annotation: match[1], sensitive: match[2] !== 'i' };
}
