import { afterEach, describe, expect, test, vi } from 'vitest';
import { watch } from 'vue';

import { createIterativeResultCountLoader, type TotalsInput } from '@/pages/search/model/result-count/result-count-from-query';
import type { ExecutedSearchRequest } from '@/pages/search/model/results/result-types';
import type { BLSearchResult } from '@/types/blacklabtypes';

import type { BlackLabApi } from '@/shared/api/types';
import { ApiError } from '@/shared/http/error';
import { CancelableRequest } from '@/shared/http/request';

type SearchState = 'counting' | 'finished' | 'limited';
type PendingRequest = {
	cancel: ReturnType<typeof vi.fn>;
	reject: (reason: unknown) => void;
	request: CancelableRequest<BLSearchResult>;
	resolve: (result: BLSearchResult) => void;
};

function result(state: SearchState, count: number): BLSearchResult {
	const stats = {
		documents: count,
		hits: count,
		status: state === 'counting' ? ('working' as const) : ('finished' as const),
		stoppedBecauseTooMany: state === 'limited',
		timeMs: count,
	};
	return {
		docInfos: {},
		hits: [],
		summary: {
			params: { number: 0, patt: '[]' },
			results: {
				stats: {
					counted: stats,
					largestGroupSize: undefined,
					numberOfGroups: undefined,
					processed: stats,
					subcorpusSize: { documents: count, tokens: count * 10 },
				},
				window: { actualSize: 0, firstResult: 0, hasNext: false, hasPrevious: false, requestedSize: 0 },
			},
		},
	} as BLSearchResult;
}

function pendingRequest(): PendingRequest {
	let resolve!: PendingRequest['resolve'];
	let reject!: PendingRequest['reject'];
	const promise = new Promise<BLSearchResult>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	const cancel = vi.fn();
	return { cancel, reject, request: new CancelableRequest(promise, cancel), resolve };
}

function apiHarness() {
	const hitRequests: PendingRequest[] = [];
	const docRequests: PendingRequest[] = [];
	const collocationRequests: PendingRequest[] = [];
	const getHits = vi.fn(() => {
		const pending = pendingRequest();
		hitRequests.push(pending);
		return pending.request;
	});
	const getDocs = vi.fn(() => {
		const pending = pendingRequest();
		docRequests.push(pending);
		return pending.request;
	});
	const getCollocations = vi.fn(() => {
		const pending = pendingRequest();
		collocationRequests.push(pending);
		return pending.request;
	});
	return { api: { getCollocations, getDocs, getHits } as unknown as BlackLabApi, collocationRequests, docRequests, getCollocations, getDocs, getHits, hitRequests };
}

function input(results: BLSearchResult, operation: 'hits' | 'docs' = 'hits'): TotalsInput {
	const request: ExecutedSearchRequest = operation === 'hits' ? { operation, params: { number: 20, patt: '[]' } } : { operation, params: { number: 20 } };
	return { annotatedFieldId: 'contents', indexId: 'corpus', request, results };
}

async function settleRequest() {
	for (let i = 0; i < 8; i++) await Promise.resolve();
}

afterEach(() => {
	vi.useRealTimers();
});

describe('createIterativeResultCountLoader', () => {
	test('uses one polling pipeline and publishes every intermediate response through the terminal response', async () => {
		vi.useFakeTimers();
		const harness = apiHarness();
		const initial = result('counting', 1);
		const intermediate = result('counting', 2);
		const finished = result('finished', 3);
		const loader = createIterativeResultCountLoader(input(initial), harness.api, { intervalMs: 100, timeoutMs: 1000 });
		const updates: BLSearchResult[] = [];
		const stop = watch(
			() => loader.current.value.value,
			value => value && updates.push(value.results),
			{ flush: 'sync' },
		);

		expect(loader.current.value.value?.results).toEqual(initial);
		expect(loader.current.value.value?.state).toBe('counting');
		expect(harness.getHits).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getHits).toHaveBeenCalledOnce();
		expect(harness.getHits).toHaveBeenCalledWith('corpus', { first: 0, number: 0, patt: '[]' });

		harness.hitRequests[0].resolve(intermediate);
		await settleRequest();
		expect(loader.current.value.value?.results).toEqual(intermediate);

		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getHits).toHaveBeenCalledTimes(2);
		harness.hitRequests[1].resolve(finished);
		await settleRequest();

		expect(loader.current.value.value?.results).toEqual(finished);
		expect(loader.current.value.value?.state).toBe('finished');
		expect(updates).toEqual([intermediate, finished]);
		await vi.advanceTimersByTimeAsync(1000);
		expect(harness.getHits).toHaveBeenCalledTimes(2);

		stop();
		loader.dispose();
	});

	test('pauses and cancels on timeout, then continues from the latest total without restarting an active count', async () => {
		vi.useFakeTimers();
		const harness = apiHarness();
		const intermediate = result('counting', 2);
		const resumed = result('counting', 3);
		const loader = createIterativeResultCountLoader(input(result('counting', 1)), harness.api, { intervalMs: 100, timeoutMs: 250 });

		await vi.advanceTimersByTimeAsync(100);
		harness.hitRequests[0].resolve(intermediate);
		await settleRequest();
		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getHits).toHaveBeenCalledTimes(2);
		expect(harness.hitRequests[1].cancel).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(50);
		expect(harness.hitRequests[1].cancel).toHaveBeenCalledOnce();
		expect(loader.current.value.value).toMatchObject({ results: intermediate, state: 'paused' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(harness.getHits).toHaveBeenCalledTimes(2);

		loader.continueCounting();
		expect(loader.current.value.value).toMatchObject({ results: intermediate, state: 'counting' });
		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getHits).toHaveBeenCalledTimes(3);

		loader.continueCounting();
		expect(harness.hitRequests[2].cancel).not.toHaveBeenCalled();
		expect(harness.getHits).toHaveBeenCalledTimes(3);
		harness.hitRequests[2].resolve(resumed);
		await settleRequest();
		expect(loader.current.value.value).toMatchObject({ results: resumed, state: 'counting' });

		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getHits).toHaveBeenCalledTimes(4);
		loader.dispose();
		expect(harness.hitRequests[3].cancel).toHaveBeenCalledOnce();
	});

	test.each(['finished', 'limited'] as const)('leaves an initially %s total terminal without polling or duplicating it', async state => {
		vi.useFakeTimers();
		const harness = apiHarness();
		const initial = result(state, 3);
		const loader = createIterativeResultCountLoader(input(initial), harness.api, { intervalMs: 100, timeoutMs: 250 });

		expect(loader.current.value.value?.results).toEqual(initial);
		expect(loader.current.value.value?.state).toBe(state);
		await vi.advanceTimersByTimeAsync(1000);
		expect(harness.getHits).not.toHaveBeenCalled();
		expect(loader.current.value.value?.state).toBe(state);

		loader.dispose();
	});

	test('keeps request errors terminal and retries from the initial result', async () => {
		vi.useFakeTimers();
		const harness = apiHarness();
		const initial = result('counting', 1);
		const loader = createIterativeResultCountLoader(input(initial), harness.api, { intervalMs: 100, timeoutMs: 1000 });
		const error = new ApiError('Failed', 'Could not count', 'Server error', 500);

		await vi.advanceTimersByTimeAsync(100);
		harness.hitRequests[0].reject(error);
		await settleRequest();
		expect(loader.current.value.isError()).toBe(true);
		expect(loader.current.value.error).toBe(error);
		expect(loader.current.value.value).toBeUndefined();

		await vi.advanceTimersByTimeAsync(1000);
		expect(harness.getHits).toHaveBeenCalledOnce();
		loader.continueCounting();
		expect(loader.current.value.value?.results).toEqual(initial);
		expect(loader.current.value.error).toBeUndefined();

		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getHits).toHaveBeenCalledTimes(2);
		harness.hitRequests[1].resolve(result('finished', 3));
		await settleRequest();
		expect(loader.current.value.value?.state).toBe('finished');

		loader.dispose();
	});

	test('a cancelled transport clears the count and ends polling', async () => {
		vi.useFakeTimers();
		const harness = apiHarness();
		const loader = createIterativeResultCountLoader(input(result('counting', 1)), harness.api, { intervalMs: 100, timeoutMs: 250 });
		await vi.advanceTimersByTimeAsync(100);
		harness.hitRequests[0].reject(ApiError.CANCELLED);
		await vi.advanceTimersByTimeAsync(1000);
		expect(loader.current.value.isEmpty()).toBe(true);
		expect(harness.getHits).toHaveBeenCalledOnce();
		loader.dispose();
	});

	test('switching and disposal cancel superseded timers and requests', async () => {
		vi.useFakeTimers();
		const harness = apiHarness();
		const loader = createIterativeResultCountLoader(input(result('counting', 1)), harness.api, { intervalMs: 100, timeoutMs: 1000 });

		await vi.advanceTimersByTimeAsync(50);
		loader.next(input(result('counting', 2)));
		await vi.advanceTimersByTimeAsync(50);
		expect(harness.getHits).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(50);
		expect(harness.getHits).toHaveBeenCalledOnce();

		loader.next(input(result('counting', 3)));
		expect(harness.hitRequests[0].cancel).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getHits).toHaveBeenCalledTimes(2);

		loader.dispose();
		expect(harness.hitRequests[1].cancel).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(1000);
		expect(harness.getHits).toHaveBeenCalledTimes(2);
	});

	test('polls the document endpoint for document totals', async () => {
		vi.useFakeTimers();
		const harness = apiHarness();
		const loader = createIterativeResultCountLoader(input(result('counting', 1), 'docs'), harness.api, { intervalMs: 100 });

		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getDocs).toHaveBeenCalledOnce();
		expect(harness.getHits).not.toHaveBeenCalled();

		loader.dispose();
		expect(harness.docRequests[0].cancel).toHaveBeenCalledOnce();
	});

	test('polls collocations with the exact executed parameters and only total-count overrides', async () => {
		vi.useFakeTimers();
		const harness = apiHarness();
		const request: ExecutedSearchRequest = {
			operation: 'collocations',
			params: {
				patt: '[word="water"]',
				collpatt: '[lemma="ship"]',
				colltype: 'proximity',
				context: '3:4',
				group: 'hit:lemma:i',
				viewgroup: 'cws:contents%lemma:i:ship',
				scorertype: 'coll-dice',
				filter: 'year:2020',
				first: 40,
				number: 20,
				sort: '-hitposition',
				subcorpussize: false,
			},
		};
		const loader = createIterativeResultCountLoader({ annotatedFieldId: 'contents', indexId: 'corpus', request, results: result('counting', 1) }, harness.api, {
			intervalMs: 100,
		});

		await vi.advanceTimersByTimeAsync(100);
		expect(harness.getCollocations).toHaveBeenCalledWith('corpus', {
			...request.params,
			first: 0,
			number: 0,
		});
		expect(harness.getHits).not.toHaveBeenCalled();
		expect(harness.getDocs).not.toHaveBeenCalled();

		loader.dispose();
		expect(harness.collocationRequests[0].cancel).toHaveBeenCalledOnce();
	});
});
