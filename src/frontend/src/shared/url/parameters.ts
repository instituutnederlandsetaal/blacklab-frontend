/** Read scalar URL parameters using the first nonempty string under the name or its aliases. */
export function createQueryReader(aliases: Readonly<Record<string, readonly string[]>>) {
	const defaults = new Map(Object.entries(aliases));
	function queryString(query: Record<string, unknown>, name: string, aliases = defaults.get(name) ?? []): string | null {
		for (const key of [name, ...aliases]) {
			const value = [query[key]].flat().find(value => typeof value === 'string' && value !== '');
			if (typeof value === 'string') return value;
		}
		return null;
	}

	/** Use the same precedence as queryString, returning null when the chosen value is absent or non-finite. */
	function queryNumber(query: Record<string, unknown>, key: string): number | null {
		const value = queryString(query, key);
		return value !== null && Number.isFinite(Number(value)) ? Number(value) : null;
	}

	return { queryString, queryNumber };
}
