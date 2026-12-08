import { expect, test } from 'vitest';
import { shallowRef } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import { createArticleNavigation } from '@/pages/article/article-navigation';
import type { Corpus } from '@/types/apptypes';

import { articleLocation } from '@/shared/url/article-link';

function corpus(mainAnnotatedField: string, ...fields: string[]) {
	return { id: 'test', mainAnnotatedField, allAnnotatedFieldsMap: Object.fromEntries([mainAnnotatedField, ...fields].map(id => [id, { id }])) } as unknown as Corpus;
}

function articleRouter() {
	return createRouter({
		history: createMemoryHistory('/frontend'),
		routes: [
			{ name: 'article', path: '/:corpus/docs/:docId', component: {} },
			{ name: 'search', path: '/:corpus/search', component: {} },
		],
	});
}

const index = corpus('contents', 'translation');
const parallel = corpus('contents__nl', 'contents__en');

test.each([
	{ corpus: index, field: 'contents', searchfield: 'contents', expected: { patt: '[]' } },
	{ corpus: parallel, field: 'contents__en', searchfield: 'contents__nl', expected: { patt: '[]', field: 'contents__en', searchfield: 'contents__nl' } },
	{ corpus: parallel, field: 'contents__en', searchfield: 'contents__en', expected: { patt: '[]', field: 'contents__en' } },
	{ corpus: parallel, field: 'contents__nl', searchfield: 'contents__en', expected: { patt: '[]', searchfield: 'contents__en' } },
])('links to $field from $searchfield with the required fields', ({ corpus, expected, ...fields }) => {
	const route = articleRouter().resolve(articleLocation(corpus, 'doc/#', { patt: '[]', ...fields }));
	expect(route.path).toBe('/test/docs/doc%2F%23');
	expect(route.query).toEqual(expected);
});

test('opening a document without a pattern only needs the displayed field', () => {
	expect(articleLocation(index, '1', { field: 'translation', searchfield: 'contents' }).query).toEqual({ field: 'translation' });
});

test('paging an incoming article changes only its position and Back restores the hit', async () => {
	const router = articleRouter();
	const article = createArticleNavigation(router, parallel);
	const link = '/test/docs/doc%2F2?field=en&searchField=nl&query=[]&pattgapdata=two+words&findhit=0&flag&ext=one&ext=two#text';
	await router.push(link);
	const incoming = router.currentRoute.value;
	expect(article.document.value).toMatchObject({ docId: 'doc/2', field: 'contents__en', searchfield: 'contents__nl', patt: '[]', pattgapdata: 'two words', findhit: 0 });
	await article.showPage(2, 10);
	const { findhit: _hit, ...query } = incoming.query;
	expect(router.currentRoute.value).toMatchObject({ path: incoming.path, hash: '#text', query: { ...query, wordstart: '20', wordend: '30' } });
	expect(router.currentRoute.value.query.findhit).toBeUndefined();
	expect(article.document.value).toMatchObject({ wordstart: 20, wordend: 30, findhit: null });

	const back = new Promise<void>(resolve => {
		const stop = router.afterEach(() => {
			stop();
			resolve();
		});
	});
	router.back();
	await back;
	expect(router.currentRoute.value.fullPath).toBe(incoming.fullPath);
	expect(article.document.value).toMatchObject({ wordstart: null, wordend: null, findhit: 0 });
});

test('a hit navigation takes effect only after the router accepts it', async () => {
	const router = articleRouter();
	const article = createArticleNavigation(router, index);
	await router.push('/test/docs/doc-1?wordstart=10&wordend=20');
	const stop = router.beforeEach(() => false);
	await article.showHit(27);
	expect(article.document.value).toMatchObject({ wordstart: 10, wordend: 20, findhit: null });
	stop();
	await article.showHit(27);
	expect(router.currentRoute.value.query).toEqual({ findhit: '27' });
	expect(article.document.value).toMatchObject({ wordstart: null, wordend: null, findhit: 27 });
});

test('reading an article waits for its corpus and leaving it disables pagination', async () => {
	const router = articleRouter();
	const loaded = shallowRef<Corpus>();
	const article = createArticleNavigation(router, loaded);
	await router.push('/test/docs/doc-1?findhit=12');
	expect(article.document.value).toBeUndefined();
	loaded.value = index;
	expect(article.document.value).toMatchObject({ docId: 'doc-1', findhit: 12 });
	await router.push('/test/search');
	await article.showHit(42);
	expect(article.document.value).toBeUndefined();
	expect(router.currentRoute.value.fullPath).toBe('/test/search');
});

test('prefers the canonical pattern in old document links', async () => {
	const router = articleRouter();
	const article = createArticleNavigation(router, index);
	await router.push('/test/docs/doc-1?query=legacy&patt=canonical');
	expect(article.document.value?.patt).toBe('canonical');
});
