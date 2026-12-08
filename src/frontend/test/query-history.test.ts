// @vitest-environment jsdom

import { beforeEach, describe, expect, test } from 'vitest';

import { writeQueryFile } from '@/pages/search/history/query-file';
import { QueryHistory } from '@/pages/search/history/query-history';

let history: QueryHistory;
const corpus = { id: 'test-corpus', timeModified: 'now' };
beforeEach(() => {
	window.localStorage.clear();
	history = new QueryHistory(corpus);
});

describe('URL query history', () => {
	test('each corpus keeps its own history while another corpus is active', () => {
		const other = new QueryHistory({ id: 'other', timeModified: 'now' });
		history.addEntry({ url: '/test-corpus/search/hits?patt=water' });
		other.addEntry({ url: '/other/search/docs?filter=author:Austen' });
		expect(new QueryHistory(corpus).entries.map(entry => entry.url)).toEqual([window.location.origin + '/test-corpus/search/hits?patt=water']);
		expect(other.entries.map(entry => entry.url)).toEqual([window.location.origin + '/other/search/docs?filter=author:Austen']);
	});

	test.each(['', '/blacklab-frontend'])('includes the origin in saved result links under "%s" while preserving the trailing slash and hash', base => {
		const url = `${base}/test-corpus/search/hits/?patt=[]#results`;
		history.addEntry({ url });
		expect(history.entries[0].url).toBe(window.location.origin + url);
		expect(history.entries[0]).toMatchObject({ viewedResults: 'hits', collocation: false, groupBy: [] });
	});

	test.each([
		['pattern', 'patt=[word="water"]', 'patt=[word="ship"]'],
		['gap values', 'patt=[word="@@"]&pattgapdata=water', 'patt=[word="@@"]&pattgapdata=ship'],
		['filter', 'filter=author:Austen', 'filter=author:Bronte'],
		['search field', 'searchfield=contents__nl', 'searchfield=contents__en'],
		['collocation window', 'patt=[]&colltype=proximity&context=3', 'patt=[]&colltype=proximity&context=5'],
	])('keeps searches with different %s settings', (_label, first, second) => {
		for (const query of [first, second]) history.addEntry({ url: '/test-corpus/search/hits?' + query });
		expect(history.entries).toHaveLength(2);
	});

	test('retains different searches with the same legacy hash', () => {
		for (const patt of ['Aa', 'BB']) history.addEntry({ url: '/test-corpus/search/hits?patt=' + patt });
		expect(history.entries.map(entry => entry.displayValues.pattern)).toEqual(['BB', 'Aa']);
	});

	test('ignores grouping on collocations when recording history', () => {
		const url = '/test-corpus/search/hits?patt=water&colltype=proximity';
		history.addEntry({ url });
		history.addEntry({ url: url + '&group=hit:word' });
		expect(history.entries).toHaveLength(1);
		expect(history.entries[0].groupBy).toEqual([]);
	});

	test('deduplicates queries when only result settings differ', () => {
		for (const query of ['first=0&number=20&sort=hit:word&scorertype=coll-dice', 'first=40&number=50&sort=-hit:word&scorertype=coll-salience'])
			history.addEntry({ url: '/test-corpus/search/hits?patt=[]&' + query });
		expect(history.entries).toHaveLength(1);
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
		history = new QueryHistory(corpus);
		expect(history.entries).toMatchObject([{ url: window.location.origin + url, displayValues: { pattern: 'Any word', filters: '-' } }]);
	});

	test('a downloaded search contains the readable summary and a shareable URL', async () => {
		history = new QueryHistory({ ...corpus, id: '日本語' });
		const url = '/日本語/search/hits?patt=[word="水😀"]';
		history.addEntry({ url, displayValues: { pattern: '日本語\n😀', filters: '著者: 夏目漱石' } });
		const { file } = writeQueryFile(history.entries[0]);
		const contents = await new Promise<string>(resolve => {
			const reader = new FileReader();
			reader.onload = () => resolve(reader.result as string);
			reader.readAsText(file);
		});
		expect(contents).toContain('# Results: hits');
		expect(contents).toContain('# Pattern: 日本語');
		expect(contents).toContain('# Filters: 著者: 夏目漱石');
		const savedUrl = new URL(contents.trim().split('\n').at(-1)!);
		expect(savedUrl.origin).toBe(window.location.origin);
		expect(decodeURIComponent(savedUrl.pathname)).toBe('/日本語/search/hits');
		expect(savedUrl.searchParams.get('patt')).toBe('[word="水😀"]');
	});
});
