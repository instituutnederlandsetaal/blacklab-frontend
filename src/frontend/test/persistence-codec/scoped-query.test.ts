import { expect, test } from 'vitest';

import { createScopedQueryCodec } from '@/shared/persistence-codec';

test('query codec instances use their own prefix and reserved keys', () => {
	const preferences = createScopedQueryCodec({ prefix: 'prefs.', reservedKeys: ['version'] });
	const profile = createScopedQueryCodec({ prefix: 'profile.', reservedKeys: [] });
	const query = {
		[preferences.key('version')]: '2',
		[preferences.key('theme')]: ['dark', null],
		[profile.key('version')]: '3',
		[preferences.key('')]: 'ignored',
		theme: 'ignored',
	};

	expect(preferences.isReserved('version')).toBe(true);
	expect(preferences.read(query)).toEqual({ fields: new Map([['theme', ['dark']]]), metadata: new Map([['version', ['2']]]) });
	expect(profile.isReserved('version')).toBe(false);
	expect(profile.read(query)).toEqual({ fields: new Map([['version', ['3']]]), metadata: new Map() });
});
