export function parseGroupingAnnotation(name: string) {
	const [fieldName, annotation, extra] = name.includes('%') ? name.split('%') : [undefined, name];
	if (!annotation || extra !== undefined) return;
	return { fieldName, annotation };
}

/** BlackLab defaults to sensitive matching when the hit property omits its suffix. */
export function serializeHitGrouping(annotation: string, sensitive = false): string {
	return `hit:${annotation}${sensitive ? '' : ':i'}`;
}

export function parseHitGrouping(value: string) {
	const match = /^hit:([^:,]+)(?::([si]))?$/.exec(value);
	const annotation = match && parseGroupingAnnotation(match[1]);
	if (annotation) return { ...annotation, sensitive: match[2] !== 'i' };
}

export function normalizeHitGrouping(value: string | null | undefined) {
	const hit = value && parseHitGrouping(value);
	return hit && hit.fieldName === undefined ? serializeHitGrouping(hit.annotation, hit.sensitive) : value;
}
