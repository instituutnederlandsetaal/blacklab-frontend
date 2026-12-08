import { describe, expect, test } from 'vitest';

import { combineCqlPatterns, compileCql, compileFilter } from '@/shared/blacklab-query/compile';
import { annotation, booleanNode, filter, filterRange, rawCql, textPredicate, within, withinAttributeRange, type CqlPatternNode } from '@/shared/blacklab-query/nodes';

describe('query serialization and normalization', () => {
	test('and/or composition folds compatible token predicates', () => {
		const word = annotation('word', 'wildcard', 'water')!;
		const lemma = annotation('lemma', 'wildcard', 'water')!;
		expect(compileCql(combineCqlPatterns([word, lemma], 'and')!)).toBe('[word="water" & lemma="water"]');
		expect(compileCql(combineCqlPatterns([word, lemma], 'or')!)).toBe('[word="water" | lemma="water"]');
	});

	test('sequence composition preserves child order', () => {
		const pattern = combineCqlPatterns([annotation('word', 'literal', 'water')!, annotation('lemma', 'literal', 'flow')!], 'sequence')!;
		expect(compileCql(pattern)).toBe('[word=l"water"] [lemma=l"flow"]');
	});

	test('compiles Lucene conjunctions', () => {
		const node = booleanNode('and', [filter('author', 'literal', 'Austen')!, filter('year', 'literal', '1813')!])!;
		expect(compileFilter(node)).toBe('(author:(Austen) AND year:(1813))');
	});

	test('drops empty Lucene text while retaining a complete range', () => {
		const node = booleanNode('and', [filter('author', 'literal', ' ')!, filterRange('year', '1800', '1900')!])!;
		expect(compileFilter(node)).toBe('year:[1800 TO 1900]');
	});

	test('normalizes compatible CQL and Lucene alternatives', () => {
		const cql = booleanNode('or', [annotation('word', 'literal', 'a*')!, annotation('lemma', 'literal', 'c')!, annotation('word', 'wildcard', 'b*')!])!;
		const lucene = booleanNode('or', [filter('author', 'literal', 'A*')!, filter('title', 'literal', 'C')!, filter('author', 'wildcard', 'B*')!])!;
		expect(compileCql(cql)?.slice(1, -1).split(' | ').sort()).toEqual([String.raw`word="a\*|b.*"`, 'lemma=l"c"'].sort());
		expect(compileFilter(lucene)?.slice(1, -1).split(' OR ').sort()).toEqual([String.raw`author:(/A\*|B.*/)`, 'title:(C)'].sort());
	});

	test('complete-query wrappers are extracted regardless of graph position', () => {
		const pattern = combineCqlPatterns([rawCql('[word="water"]'), booleanNode<CqlPatternNode>('or', [within('speech', { person: textPredicate('wildcard', 'Alice*') }), within('p')])!], 'sequence')!;
		expect(compileCql(pattern)).toBe('([word="water"]) within <speech person="Alice.*"/> overlap <p/>');
	});

	test('multiple within nodes merge matching elements and overlap distinct elements', () => {
		const range = { low: '3', high: '9999' };
		const pattern = combineCqlPatterns(
			[
				rawCql('[word="water"]'),
				within('speech', { person: textPredicate('wildcard', 'Alice*') }),
				within('speech', { role: textPredicate('literal', 'host') }),
				within('p', withinAttributeRange('n', range)),
			],
			'and',
		)!;
		expect(compileCql(pattern)).toBe('([word="water"]) within <speech person="Alice.*" role="host"/> overlap <p n=in[3,9999]/>');
	});

	test('merges compatible alternatives across structured boundaries', () => {
		const pattern = booleanNode<CqlPatternNode>('or', [
			annotation('word', 'wildcard', 'a')!,
			booleanNode('and', [annotation('lemma', 'wildcard', 'b')!, annotation('pos', 'wildcard', 'N')!])!,
			annotation('word', 'wildcard', 'c')!,
		])!;
		expect(compileCql(pattern)?.slice(1, -1).split(' | ').sort()).toEqual(['word="a|c"', '(lemma="b" & pos="N")'].sort());
	});

	test('keeps comparison and sensitivity semantics separate', () => {
		const pattern = booleanNode('or', [
			annotation('word', 'literal', 'a', { caseSensitive: true })!,
			annotation('word', 'literal', 'b', { caseSensitive: false })!,
			annotation('word', 'literal', 'c', { caseSensitive: false, operator: '!=' })!,
		])!;
		expect(compileCql(pattern)?.slice(1, -1).split(' | ').sort()).toEqual(['word=l"(?-i)a"', 'word=l"(?i)b"', 'word!=l"(?i)c"'].sort());
	});

	test('merges compatible negative token predicates under and', () => {
		const options = { caseSensitive: true, operator: '!=' as const };
		const pattern = booleanNode('and', [annotation('word', 'literal', 'a', options)!, annotation('word', 'wildcard', 'b*', options)!])!;
		expect(compileCql(pattern)).toBe('[word!="(?-i)a|b.*"]');
	});

	test('merges all compatible Lucene alternatives', () => {
		const node = booleanNode('or', [filter('author', 'literal', 'A|B')!, filter('author', 'wildcard', 'C*')!, filter('title', 'literal', 'D')!, filter('author', 'literal', 'E')!])!;
		expect(compileFilter(node)?.slice(1, -1).split(' OR ').sort()).toEqual([String.raw`author:(/A\|B|C.*|E/)`, 'title:(D)'].sort());
	});

	test('flattens matching CQL and Lucene boolean operators', () => {
		const cql = booleanNode('and', [rawCql('[word="a"]'), booleanNode('and', [rawCql('[lemma="b"]'), rawCql('[pos="N"]')])!])!;
		const lucene = booleanNode('and', [filter('author', 'literal', 'alice')!, booleanNode('and', [filter('title', 'literal', 'water')!, filter('year', 'literal', '2020')!])!])!;
		expect(compileCql(cql)).toBe('([word="a"] & [lemma="b"] & [pos="N"])');
		expect(compileFilter(lucene)).toBe('(author:(alice) AND title:(water) AND year:(2020))');
	});

	test('emits escaped wrapper values, complete ranges, and empty tags', () => {
		const people = booleanNode('or', [textPredicate('wildcard', 'A"B'), textPredicate('wildcard', 'C?')])!;
		const pattern = combineCqlPatterns([within('speech', { person: people }), within('p', withinAttributeRange('n', { low: '0', high: '5' })), within('div')], 'and')!;
		expect(compileCql(pattern)).toBe(String.raw`<speech person="A\\"B|C."/> overlap <p n=in[0,5]/> overlap <div/>`);
	});

	test('keeps explicit regex wrapper predicates separate from escaped values', () => {
		const values = booleanNode('or', [textPredicate('literal', 'A*'), textPredicate('wildcard', 'B*'), textPredicate('wildcard', String.raw`D\*`), textPredicate('regex', 'C/.+')])!;
		expect(
			compileCql(within('speech', { person: values }))
				?.slice(9, -3)
				.split(' | ')
				.sort(),
		).toEqual([String.raw`person="A\*|B.*|D\*"`, 'person="C/.+"'].sort());
	});
});
