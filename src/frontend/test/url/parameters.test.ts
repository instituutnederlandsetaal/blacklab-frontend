import { expect, test } from 'vitest';

import { createQueryReader } from '@/shared/url/parameters';

test('canonical values and explicit aliases take precedence over configured fallbacks', () => {
	const locale = createQueryReader({ language: ['lang'] });
	const preferences = createQueryReader({ language: ['locale'] });
	const query = { language: [null, ''], lang: 'nl', locale: 'en', iso: 'de' };

	expect(locale.queryString(query, 'language')).toBe('nl');
	expect(preferences.queryString(query, 'language')).toBe('en');
	expect(locale.queryString(query, 'language', ['iso'])).toBe('de');
	expect(locale.queryString({ ...query, language: ['', 'fr', 'es'] }, 'language')).toBe('fr');
});

test('numeric parameters can use an alias and must be finite', () => {
	const { queryNumber } = createQueryReader({ page: ['p'] });

	expect(queryNumber({ p: '0' }, 'page')).toBe(0);
	expect(queryNumber({ page: 'Infinity', p: '1' }, 'page')).toBeNull();
});
