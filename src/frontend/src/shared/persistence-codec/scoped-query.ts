/** Keep persisted query values in a namespace, with designated keys for metadata. */
export function createScopedQueryCodec({ prefix, reservedKeys }: { prefix: string; reservedKeys: readonly string[] }) {
	const reserved = new Set(reservedKeys);

	return {
		key: (key: string) => prefix + key,
		isReserved: (key: string) => reserved.has(key),
		read(query: Record<string, unknown>) {
			const fields = new Map<string, string[]>();
			const metadata = new Map<string, string[]>();
			for (const [name, value] of Object.entries(query)) {
				if (!name.startsWith(prefix) || name.length === prefix.length) continue;
				const key = name.slice(prefix.length);
				const values = Array.isArray(value) ? value : [value];
				const target = reserved.has(key) ? metadata : fields;
				target.set(
					key,
					values.filter((v): v is string => typeof v === 'string'),
				);
			}
			return { fields, metadata };
		},
	};
}
