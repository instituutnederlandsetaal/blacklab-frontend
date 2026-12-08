/** Use the first nonempty value of the first matching key. */
export function queryString(query: Record<string, unknown>, ...keys: string[]): string | null {
	for (const key of keys) {
		const raw = query[key];
		const value = Array.isArray(raw) ? raw.find(value => typeof value === 'string' && value !== '') : raw;
		if (typeof value === 'string' && value !== '') return value;
	}
	return null;
}

export function queryNumber(query: Record<string, unknown>, key: string): number | null {
	const value = queryString(query, key);
	return value !== null && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
}
