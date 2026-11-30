// Run with node --experimental-strip-types --test test/blacklab-versioned-api.test.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBlackLabPaths } from '../src/api/blacklab-paths.ts';
import { blacklabResponses, readVersionedResponse } from '../src/api/blacklab-responses.ts';

const normalize = (version, endpoint, response) => readVersionedResponse(version, async () => response, blacklabResponses[endpoint]);

test('corpus paths select the API version and encode each identifier', () => {
	const v4 = createBlackLabPaths(4);
	const v5 = createBlackLabPaths(5);
	assert.equal(v4.snippet('me:public', 'a b'), 'me%3Apublic/docs/a%20b/snippet/');
	assert.equal(v5.snippet('me:public', 'a b'), 'corpora/me%3Apublic/docs/a%20b/snippet/');
	assert.equal(v5.documentContents('test', 'pid #?+'), 'corpora/test/docs/pid%20%23%3F%2B/contents');
	assert.equal(v4.formats(), v5.formats());
});

test('server info preserves native corpus counts and legacy display names', async () => {
	const base = { status: 'available', timeModified: '' };
	const v4 = await normalize(4, 'server', {
		indices: { sample: { ...base, displayName: 'Sample', tokenCount: 14 } },
		corpora: { sample: { ...base, tokenCount: 14, documentCount: 2 } },
	});
	assert.equal(v4.corpora.sample.displayName, 'Sample');
	assert.equal(v4.corpora.sample.documentCount, 2);
	const v5 = await normalize(5, 'server', {
		corpora: { sample: { ...base, count: { tokens: 14, documents: 2, docVersions: 4 }, custom: { displayName: 'Sample' } } },
	});
	assert.equal(v5.corpora.sample.displayName, 'Sample');
	assert.equal(v5.corpora.sample.docVersions, 4);
});

test('native metadata restores custom corpus settings and complete annotation values', async () => {
	const corpus = await normalize(5, 'corpus', {
		corpusName: 'sample',
		mainAnnotatedField: 'contents',
		pidField: 'pid',
		count: { tokens: 14, documents: 2 },
		custom: {
			titleField: 'title',
			annotationGroups: { contents: [{ groupName: 'Main', annotations: ['pos'], addRemainingAnnotations: true }] },
		},
		annotatedFields: {
			contents: {
				fieldName: 'contents',
				annotations: {
					pos: { valueListComplete: true, terms: { noun: 8, verb: 6 }, custom: { uiType: 'select' } },
				},
			},
		},
		metadataFields: { title: { fieldName: 'title', custom: { displayName: 'Title' } } },
	});
	assert.deepEqual(corpus.fieldInfo, { pidField: 'pid', titleField: 'title', dateField: undefined, authorField: undefined });
	assert.deepEqual(corpus.annotatedFields.contents.annotations.pos.values, ['noun', 'verb']);
	assert.deepEqual(corpus.annotationGroups.contents, [{ name: 'Main', annotations: ['pos'], includeRemaining: true }]);
	assert.deepEqual(corpus.metadataFields.title.fieldValues, {});
});

const summary = {
	params: { number: 1, subcorpussize: true },
	results: {
		window: { firstResult: 2, requestedSize: 1, actualSize: 1, hasPrevious: true, hasNext: false },
		stats: {
			processed: { status: 'incomplete (too many results, aborted)', hits: 3, documents: 2, timeMs: 5 },
			counted: { status: 'working', hits: 7, documents: 2, timeMs: 9 },
			subcorpusSize: { documents: 2, tokens: 14 },
		},
	},
};

test('native hits normalize result windows, counting state, parallel contexts and document metadata', async () => {
	const normalized = await normalize(5, 'hits', {
		summary: { ...summary, pattern: { fieldName: 'contents__en' } },
		hits: [{
			docPid: '42',
			match: { punct: [' '], word: ['one'] },
			after: { punct: [' '], word: ['two'] },
			otherFields: { contents__nl: { match: { punct: [' '], word: ['een'] } } },
		}],
		docInfos: {
			42: {
				metadata: { title: ['Example'] },
				tokenCounts: [{ fieldName: 'contents__nl', tokens: 9 }, { fieldName: 'contents__en', tokens: 5 }],
				mayView: true,
			},
		},
	});
	assert.equal(normalized.summary.windowFirstResult, 2);
	assert.equal(normalized.summary.windowHasNext, false);
	assert.equal(normalized.summary.numberOfHits, 7);
	assert.equal(normalized.summary.stillCounting, true);
	assert.equal(normalized.summary.stoppedRetrievingHits, true);
	assert.deepEqual(normalized.hits[0].left, { punct: [], word: [] });
	assert.deepEqual(normalized.hits[0].right.word, ['two']);
	assert.deepEqual(normalized.hits[0].otherFields.contents__nl.right, { punct: [], word: [] });
	assert.deepEqual(normalized.docInfos[42].title, ['Example']);
	assert.equal(normalized.docInfos[42].lengthInTokens, 5);
});

test('native document groups expose token totals through the app model', async () => {
	const normalized = await normalize(5, 'docs', {
		summary: {
			...summary,
			results: { ...summary.results, stats: { ...summary.results.stats, numberOfGroups: 3, largestGroupSize: 2 } },
		},
		docGroups: [{ identity: 'str:fiction', size: 2, tokens: 14 }],
	});
	assert.equal(normalized.docGroups[0].numberOfTokens, 14);
	assert.equal(normalized.summary.numberOfGroups, 3);
	assert.equal(normalized.summary.subcorpusSize.tokens, 14);
});

test('standalone snippets from either API fill missing context and preserve hit information', async () => {
	const hit = { docPid: '42', start: 0, end: 1, match: { punct: [''], word: ['one'] } };
	const context = { punct: [' '], word: ['two'] };
	const v4 = await normalize(4, 'snippet', { ...hit, right: context });
	const v5 = await normalize(5, 'snippet', { ...hit, after: context });
	assert.deepEqual(v4, { ...hit, left: { punct: [], word: [] }, right: context });
	assert.deepEqual(v5, v4);
});
