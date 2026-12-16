import { expect, test } from 'vitest';

import { hitsParameters } from '@/pages/search/model/results/collocation-request';

test.each([
	['0:4', undefined, 'meet([], [lemma="boot"],-4,-1)'],
	['3:0', undefined, 'meet([], [lemma="boot"],1,3)'],
	['3:4', 's', 'meet_within([], [lemma="boot"], <s/>,-4,3)'],
	[5, undefined, 'meet([], [lemma="boot"],-5,5)'],
	[0, undefined, 'meet([], [lemma="boot"],-1,1)'],
	[undefined, 's', 'meet_within([], [lemma="boot"], <s/>)'],
	['s', undefined, 'meet_within([], [lemma="boot"], <s/>)'],
] as const)('expands context %s within %s for endpoints requiring BCQL', (context, within, patt) => {
	const params = {
		patt: '[lemma="boot"]',
		colltype: 'proximity',
		group: 'hit:word:i',
		viewgroup: 'cws:contents%word:i:ship',
		number: 20,
		context,
		within,
	};
	expect(hitsParameters(params).patt).toBe(patt);
});
