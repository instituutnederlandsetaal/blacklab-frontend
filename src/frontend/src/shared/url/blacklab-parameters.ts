import { queryString as readString } from './parameters';

export { queryNumber } from './parameters';
const legacyAliases: Record<string, string[]> = { patt: ['query'], searchfield: ['searchField', 'field'] };
export function queryString(query: Record<string, unknown>, key: string, aliases = legacyAliases[key] ?? []) {
	return readString(query, key, ...aliases);
}
