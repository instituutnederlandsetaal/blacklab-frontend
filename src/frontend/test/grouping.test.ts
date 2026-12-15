import { expect, test } from 'vitest';

import { parseGroupBy, parseSortBy, serializeSortByOrGroupBy } from '@/pages/search/results/groupby/grouping';

test('round-trips Explore groups and aliases without changing sensitivity', () => {
	for (const [input, canonical] of [
		['hit:lemma', 'hit:lemma'],
		['hit:contents__nl%lemma:s', 'hit:contents__nl%lemma'],
		['context:word:i:H', 'hit:word:i'],
		['context:word:s:B', 'before:word'],
		['right:contents__nl%lemma', 'after:contents__nl%lemma'],
		['context:word:s:E2', 'context:word:s:E2-2'],
	]) {
		const [group] = parseGroupBy([input]);
		expect(group.type).toBe('context');
		expect(serializeSortByOrGroupBy(group)).toBe(canonical);
	}
	expect(parseSortBy('-score')).toEqual({ type: 'group-property', property: 'score', inverted: true });
});

test('passes unsupported properties through while editing an adjacent criterion', () => {
	const inputs = ['decade:year', 'context:word:s:H2-', 'context:word:s:H1;E1', 'hit:word:ci', 'context:word:di:H1-2', 'capture:word:i:name:unknown', 'context', 'span-attribute:s:class:di'];
	const groups = parseGroupBy(inputs);
	expect(groups.every(g => g.type === 'custom')).toBe(true);
	const [editable] = parseGroupBy(['context:word:i:B1-2']);
	if (editable.type !== 'context' || editable.context.type !== 'positional') throw new Error('Expected editable context');
	editable.context.end = 3;
	expect(serializeSortByOrGroupBy([...groups, editable])).toEqual([...inputs, 'context:word:i:B1-3']);
});
