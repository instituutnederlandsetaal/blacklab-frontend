import { expect, test } from 'vitest';

import { queryString, queryNumber } from '@/shared/url/parameters';

test('reads the first nonempty scalar in URL key order', () => {
	const query = { patt: ['', null], query: ['one', 'two'] };
	expect(queryString(query, 'patt', 'query')).toBe('one');
	expect(queryString({ ...query, patt: 'canonical' }, 'patt', 'query')).toBe('canonical');
});

test('accepts zero and ignores invalid numbers', () => {
	expect(queryNumber({ page: '0' }, 'page')).toBe(0);
	expect(queryNumber({ page: 'Infinity' }, 'page')).toBeNull();
	expect(queryNumber({ page: ' ' }, 'page')).toBeNull();
});
