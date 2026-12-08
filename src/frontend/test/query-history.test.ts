// @vitest-environment jsdom

import { File } from 'node:buffer';

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { CorpusContext } from '@/features/corpus/corpus-context';
import { actions, get, getState, init } from '@/pages/search/history/query-history-store';

beforeEach(() => {
	window.localStorage.clear();
});

afterEach(() => {
	actions.clear();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('URL query history', () => {
	test('does not record URLs without search results', () => {
		for (const url of ['/test/search', '/test/docs/document']) actions.addEntry({ url });
		expect(getState()).toEqual([]);
	});

	test('imports the v4 tutorial link from another deployment and replays its local search path', () => {
		const url = 'http://localhost:8080/blacklab-frontend/example/search/docs?patt=""';
		expect(actions.addEntry({ url })).toBe(true);
		expect(getState()[0]).toMatchObject({
			path: '/example/search/docs?patt=%22%22',
			viewedResults: 'docs',
			displayValues: { pattern: '""' },
		});
	});

	test('reads the v4 Explore grouping and export label', () => {
		const url = '/test/search/hits?patt=[]&group=context:lemma:s:H&interface=' + encodeURIComponent('{"form":"explore","exploreMode":"frequency"}');
		actions.addEntry({ url });
		expect(getState()[0]).toMatchObject({ groupBy: ['context:lemma:s:H'], exportResults: 'frequency', displayValues: { pattern: '[]' } });
	});

	test('rejects malformed or non-search links without losing other saved searches', () => {
		actions.addEntry({ url: '/test/search/hits?patt=[]' });
		for (const url of ['http://[', '/test/search/%f0', '/search/hits', 'file:///test/search/hits']) expect(actions.addEntry({ url })).toBe(false);
		expect(getState()).toHaveLength(1);
	});

	test.each(['', '/blacklab-frontend'])('includes the origin in saved result links under "%s" while preserving the trailing slash and hash', base => {
		const url = `${base}/test-corpus/search/hits/?patt=[]#results`;
		actions.addEntry({ url });
		expect(getState()[0].url).toBe(window.location.origin + url);
		expect(getState()[0]).toMatchObject({ viewedResults: 'hits', collocation: false, groupBy: [] });
	});

	test.each([
		['pattern', 'patt=[word="water"]', 'patt=[word="ship"]'],
		['gap values', 'patt=[word="@@"]&pattgapdata=water', 'patt=[word="@@"]&pattgapdata=ship'],
		['filter', 'filter=author:Austen', 'filter=author:Bronte'],
		['search field', 'searchfield=contents__nl', 'searchfield=contents__en'],
		['collocation window', 'patt=[]&colltype=proximity&context=3', 'patt=[]&colltype=proximity&context=5'],
	])('keeps searches with different %s settings', (_label, first, second) => {
		for (const query of [first, second]) actions.addEntry({ url: '/test-corpus/search/hits?' + query });
		expect(getState()).toHaveLength(2);
	});

	test('retains different searches with the same legacy hash', () => {
		for (const patt of ['Aa', 'BB']) actions.addEntry({ url: '/test/search/hits?patt=' + patt });
		expect(getState().map(entry => entry.displayValues.pattern)).toEqual(['BB', 'Aa']);
	});

	test('ignores grouping on collocations when recording history', () => {
		const url = '/test/search/hits?patt=water&colltype=proximity';
		actions.addEntry({ url });
		actions.addEntry({ url: url + '&group=hit:word' });
		expect(getState()).toHaveLength(1);
		expect(getState()[0].groupBy).toEqual([]);
	});

	test('deduplicates queries when only result settings differ', () => {
		for (const query of ['first=0&number=20&sort=hit:word&scorertype=coll-dice', 'first=40&number=50&sort=-hit:word&scorertype=coll-salience'])
			actions.addEntry({ url: '/test-corpus/search/hits?patt=[]&' + query });
		expect(getState()).toHaveLength(1);
	});

	test.each([11, 12])('restores searches saved by history version %s with absolute URLs', version => {
		const url = '/test-corpus/search/hits?patt=[]';
		window.localStorage.setItem(
			'cf/history/test-corpus',
			JSON.stringify({
				version,
				indexLastModified: 'now',
				history: [
					{
						url,
						timestamp: 123,
						hash: 5,
						displayValues: { pattern: 'Any word', filters: '-' },
						patterns: { large: 'snapshot' },
						newForm: { formId: 'search.form', params: { patt: '[word="water"]' } },
					},
					{ url, timestamp: 100, hash: 6, patterns: { older: 'snapshot of the same query' } },
				],
			}),
		);
		init({ index: { id: 'test-corpus', timeModified: 'now' } } as CorpusContext);
		expect(getState()).toMatchObject([{ url: window.location.origin + url, displayValues: { pattern: 'Any word', filters: '-' } }]);
	});

	test('exported searches retain Unicode queries and readable summaries when imported', async () => {
		const url = '/日本語/search/hits?patt=[word="水😀"]';
		actions.addEntry({ url, displayValues: { pattern: '日本語\n😀', filters: '著者: 夏目漱石' } });
		const { file } = get.asFile(getState()[0]);
		const contents = await new Promise<string>(resolve => {
			const reader = new FileReader();
			reader.onload = () => resolve(reader.result as string);
			reader.readAsText(file);
		});
		expect(contents).toContain('# Pattern: 日本語');
		expect(contents).toContain('# Filters: 著者: 夏目漱石');
		const imported = await get.fromFile(new File([contents], 'unicode-query.txt'));
		const importedUrl = new URL(imported.url);
		expect(importedUrl.origin).toBe(window.location.origin);
		expect(decodeURIComponent(importedUrl.pathname)).toBe('/日本語/search/hits');
		expect(importedUrl.searchParams.get('patt')).toBe('[word="水😀"]');
	});

	test('imports a search file exported by the previous version', async () => {
		const url = '/test-corpus/search/hits?patt=[]';
		const file = new File(['# Query\n#####\n' + btoa(JSON.stringify({ version: 11, url, patterns: { old: 'snapshot' } })) + '\n#####'], 'query.txt');
		await expect(get.fromFile(file)).resolves.toEqual({ url });
	});

	test.each([undefined, '/example/docs/123'])('rejects a saved file without a replayable search URL', async url => {
		await expect(get.fromFile(new File([btoa(JSON.stringify({ version: 12, url }))], 'query.txt'))).rejects.toThrow('Could not read query file');
	});
});
