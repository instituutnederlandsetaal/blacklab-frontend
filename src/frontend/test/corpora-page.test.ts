// @vitest-environment jsdom

import { createMockApi } from '@test/mocks/api';
import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { shallowRef } from 'vue';

import { createPageBootstrapContext } from '@/app/router/page-bootstrap';
import type { NormalizedFormat, NormalizedIndexBase } from '@/types/apptypes';
import type { BLResponse } from '@/types/blacklabtypes';

import type { InitialCorporaData } from '@/shared/api/blacklabApi';
import { createLoginSystem } from '@/shared/auth/loginsystem';
import { appUser } from '@/shared/auth/user';
import { ApiError } from '@/shared/http/error';
import { CancelableRequest, resolvedRequest } from '@/shared/http/request';

import CorporaPage from '@/pages/corpora/CorporaPage.vue';
import CorpusTable from '@/pages/corpora/CorpusTable.vue';
import FormatsTable from '@/pages/corpora/FormatsTable.vue';
import ModalCreateCorpus from '@/pages/corpora/ModalCreateCorpus.vue';
import ModalCreateFormat from '@/pages/corpora/ModalCreateFormat.vue';
import ModalUpload from '@/pages/corpora/ModalUpload.vue';
import Modal from '@/shared/ui/Modal.vue';

let api: ReturnType<typeof createMockApi>;

const format = (id: string, displayName: string, owner: string | null = 'alice') => ({ id, owner, shortId: id.split(':').at(-1)!, displayName }) as NormalizedFormat;

function corpus(overrides: Partial<NormalizedIndexBase> = {}): NormalizedIndexBase {
	return {
		description: 'Description',
		displayName: 'Corpus',
		documentCount: 1,
		documentFormat: 'alice:tei',
		id: 'alice:corpus',
		indexProgress: null,
		owner: 'alice',
		status: 'available',
		timeModified: '2024-01-01 00:00:00',
		tokenCount: 2,
		...overrides,
	};
}

let login: ReturnType<typeof createLoginSystem>;

function deferredRequest<T>(cancelRejects = true) {
	let resolve!: (value: T) => void;
	let reject!: (cause: unknown) => void;
	const request = new CancelableRequest<T>(
		new Promise<T>((resolvePromise, rejectPromise) => {
			resolve = resolvePromise;
			reject = rejectPromise;
		}),
		vi.fn(() => cancelRejects && reject(ApiError.CANCELLED)),
	);
	return { request, resolve, reject };
}

const deleteResponse = { status: { message: 'Deleted' } } as BLResponse;

function mountCorporaPage(pageBootstrap = createPageBootstrapContext(), initialData?: InitialCorporaData) {
	pageBootstrap.changePage({ name: 'corpora' }, false);
	return shallowMount(CorporaPage, { props: { initialData }, global: { plugins: [pageBootstrap, api, login] } });
}

async function mountPage(initialCorpora = [corpus()]) {
	api.blacklabApi.getCorpora.mockReturnValue(resolvedRequest(initialCorpora));
	api.blacklabApi.getFormats.mockReturnValue(resolvedRequest([format('alice:tei', 'TEI')]));
	const wrapper = mountCorporaPage();
	await flushPromises();
	return wrapper;
}

function privateTable(wrapper: ReturnType<typeof shallowMount<typeof CorporaPage>>) {
	return wrapper.findAllComponents(CorpusTable).find(table => table.props('isPrivate'))!;
}

async function startUploadPoll(wrapper: ReturnType<typeof shallowMount<typeof CorporaPage>>, id = 'alice:corpus') {
	privateTable(wrapper).vm.$emit('upload', id);
	await wrapper.vm.$nextTick();
	const upload = wrapper.getComponent(ModalUpload);
	upload.vm.$emit('indexing', id);
	return upload;
}

async function confirmCorpusDeletion(wrapper: ReturnType<typeof shallowMount<typeof CorporaPage>>, id = 'alice:corpus') {
	privateTable(wrapper).vm.$emit('delete', id);
	await wrapper.vm.$nextTick();
	wrapper.getComponent(Modal).vm.$emit('confirm');
	await flushPromises();
}

beforeEach(() => {
	login = createLoginSystem(appUser(shallowRef(null), { id: 'alice', canCreateCorpus: true }), null);
	vi.useFakeTimers();
	api = createMockApi();
	api.blacklabApi.deleteCorpus.mockReturnValue(resolvedRequest(deleteResponse));
	api.blacklabApi.deleteFormat.mockReturnValue(resolvedRequest(deleteResponse));
});

afterEach(() => vi.useRealTimers());

test('deduplicates upload triggers and updates the table and upload until indexing completes', async () => {
	const first = deferredRequest<NormalizedIndexBase>();
	const second = deferredRequest<NormalizedIndexBase>();
	api.blacklabApi.getCorpusStatus.mockReturnValueOnce(first.request).mockReturnValueOnce(second.request);
	const wrapper = await mountPage();
	const upload = await startUploadPoll(wrapper);

	upload.vm.$emit('indexing', 'alice:corpus');
	expect(api.blacklabApi.getCorpusStatus).toHaveBeenCalledTimes(1);
	expect(api.blacklabApi.getCorpusStatus).toHaveBeenCalledWith('alice:corpus');

	first.resolve(corpus({ status: 'indexing', tokenCount: 10, indexProgress: { docsDone: 1, filesProcessed: 2, tokensProcessed: 3 } as NonNullable<NormalizedIndexBase['indexProgress']> }));
	await flushPromises();
	expect(privateTable(wrapper).props('corpora')[0]).toMatchObject({ status: 'indexing', tokenCount: 10 });
	expect(upload.props('corpus')).toMatchObject({ status: 'indexing', indexProgress: { docsDone: 1, filesProcessed: 2, tokensProcessed: 3 } });
	expect(api.blacklabApi.getCorpusStatus).toHaveBeenCalledTimes(1);

	await vi.runOnlyPendingTimersAsync();
	expect(api.blacklabApi.getCorpusStatus).toHaveBeenCalledTimes(2);

	second.resolve(corpus({ status: 'available', tokenCount: 20 }));
	await flushPromises();
	expect(privateTable(wrapper).props('corpora')[0]).toMatchObject({ status: 'available', tokenCount: 20 });
	expect(upload.props('corpus')).toMatchObject({ status: 'available', tokenCount: 20 });
	await vi.runOnlyPendingTimersAsync();
	expect(api.blacklabApi.getCorpusStatus).toHaveBeenCalledTimes(2);
	wrapper.unmount();
});

test('releases a failed poll for an explicit retry and gives its current error precedence', async () => {
	const failed = deferredRequest<NormalizedIndexBase>();
	const retried = deferredRequest<NormalizedIndexBase>();
	api.blacklabApi.getCorpusStatus.mockReturnValueOnce(failed.request).mockReturnValueOnce(retried.request);
	const wrapper = await mountPage();
	const upload = await startUploadPoll(wrapper);
	upload.vm.$emit('success', 'Upload complete');

	failed.reject(new Error('offline'));
	await flushPromises();
	expect(wrapper.text()).toContain('Could not retrieve status for corpus "Corpus": offline');
	expect(wrapper.text()).not.toContain('Upload complete');

	upload.vm.$emit('indexing', 'alice:corpus');
	expect(api.blacklabApi.getCorpusStatus).toHaveBeenCalledTimes(2);
	retried.resolve(corpus());
	await flushPromises();
	wrapper.unmount();
});

test('successful deletion during the delay stops the matching poll', async () => {
	api.blacklabApi.getCorpusStatus.mockReturnValue(resolvedRequest(corpus({ status: 'indexing' })));
	const wrapper = await mountPage();
	await startUploadPoll(wrapper);
	await flushPromises();

	await confirmCorpusDeletion(wrapper);
	expect(privateTable(wrapper).props('corpora')).toEqual([]);
	await vi.runOnlyPendingTimersAsync();
	expect(api.blacklabApi.getCorpusStatus).toHaveBeenCalledTimes(1);
	wrapper.unmount();
});

test('deletion and unmount cancel in-flight polls without surfacing cancellation', async () => {
	const deleting = deferredRequest<NormalizedIndexBase>();
	api.blacklabApi.getCorpusStatus.mockReturnValueOnce(deleting.request);
	const wrapper = await mountPage();
	await startUploadPoll(wrapper);
	await confirmCorpusDeletion(wrapper);
	expect(deleting.request.cancel).toHaveBeenCalledOnce();
	expect(wrapper.text()).not.toContain('Could not retrieve status');
	wrapper.unmount();

	const unmounting = deferredRequest<NormalizedIndexBase>();
	api.blacklabApi.getCorpusStatus.mockReturnValueOnce(unmounting.request);
	const nextWrapper = await mountPage();
	await startUploadPoll(nextWrapper);
	nextWrapper.unmount();
	expect(unmounting.request.cancel).toHaveBeenCalledOnce();
	await flushPromises();
});

test('keeps a newer cross-table confirmation when an earlier deletion settles and gives its error precedence', async () => {
	const corpusDeletion = deferredRequest<BLResponse>();
	const formatDeletion = deferredRequest<BLResponse>();
	api.blacklabApi.deleteCorpus.mockReturnValueOnce(corpusDeletion.request);
	api.blacklabApi.deleteFormat.mockReturnValueOnce(formatDeletion.request);
	const wrapper = await mountPage();

	privateTable(wrapper).vm.$emit('delete', 'alice:corpus');
	await wrapper.vm.$nextTick();
	wrapper.getComponent(Modal).vm.$emit('confirm');
	await wrapper.vm.$nextTick();
	wrapper.getComponent(FormatsTable).vm.$emit('delete', 'alice:tei');
	await wrapper.vm.$nextTick();

	corpusDeletion.resolve({ status: { message: 'Corpus deleted first' } } as BLResponse);
	await flushPromises();
	expect(wrapper.text()).toContain('Corpus deleted first');
	wrapper.getComponent(Modal).vm.$emit('confirm');
	expect(api.blacklabApi.deleteFormat).toHaveBeenCalledWith('alice:tei');

	formatDeletion.reject(new Error('format failure'));
	await flushPromises();
	expect(wrapper.text()).toContain('Could not delete format "TEI": format failure');
	expect(wrapper.text()).not.toContain('Corpus deleted first');
	wrapper.unmount();
});

test('unmount clears a scheduled poll', async () => {
	api.blacklabApi.getCorpusStatus.mockReturnValue(resolvedRequest(corpus({ status: 'indexing' })));
	const wrapper = await mountPage([corpus({ status: 'indexing' })]);
	await flushPromises();

	wrapper.unmount();
	await vi.runOnlyPendingTimersAsync();
	expect(api.blacklabApi.getCorpusStatus).toHaveBeenCalledTimes(1);
});

test('settles sorted corpus partitions before independently loading sorted formats', async () => {
	const serverRequest = deferredRequest<NormalizedIndexBase[]>();
	const formatsRequest = deferredRequest<NormalizedFormat[]>();
	api.blacklabApi.getCorpora.mockReturnValue(serverRequest.request);
	api.blacklabApi.getFormats.mockReturnValue(formatsRequest.request);
	const wrapper = mountCorporaPage();

	expect(api.blacklabApi.getFormats).not.toHaveBeenCalled();
	serverRequest.resolve([
		corpus({ id: 'alice:z', displayName: 'Zulu' }),
		corpus({ id: 'public:z', displayName: 'Public Z', owner: null }),
		corpus({ id: 'alice:a', displayName: 'Alpha' }),
		corpus({ id: 'public:a', displayName: 'Public A', owner: null }),
	]);
	await flushPromises();

	expect(api.blacklabApi.getFormats).toHaveBeenCalledOnce();
	const tables = wrapper.findAllComponents(CorpusTable);
	expect(tables[0].props('corpora').map((value: NormalizedIndexBase) => value.displayName)).toEqual(['Public A', 'Public Z']);
	expect(tables[1].props('corpora').map((value: NormalizedIndexBase) => value.displayName)).toEqual(['Alpha', 'Zulu']);
	expect(tables[1].props('loading')).toBe(false);
	expect(wrapper.getComponent(FormatsTable).props('loading')).toBe(true);

	formatsRequest.resolve([format('alice:z', 'Zulu'), format('public:a', 'Public', null), format('alice:a', 'Alpha')]);
	await flushPromises();
	expect(
		wrapper
			.getComponent(FormatsTable)
			.props('formats')
			.map((value: NormalizedFormat) => value.displayName),
	).toEqual(['Alpha', 'Zulu']);
	expect(tables[0].props('formats').map((value: NormalizedFormat) => value.displayName)).toEqual(['Alpha', 'Public', 'Zulu']);
	wrapper.unmount();
});

test('renders discovered corpora while fetching only the missing formats', async () => {
	const formats = deferredRequest<NormalizedFormat[]>();
	api.blacklabApi.getFormats.mockReturnValue(formats.request);
	const wrapper = mountCorporaPage(undefined, { corpora: [corpus()] });

	expect(privateTable(wrapper).props('corpora')).toEqual([corpus()]);
	expect(api.blacklabApi.getCorpora).not.toHaveBeenCalled();
	expect(wrapper.getComponent(FormatsTable).props('loading')).toBe(true);
	formats.resolve([]);
	await flushPromises();
	wrapper.unmount();
});

test('renders discovered formats while fetching only the missing corpora', async () => {
	const info = deferredRequest<NormalizedIndexBase[]>();
	api.blacklabApi.getCorpora.mockReturnValue(info.request);
	const formats = [format('alice:tei', 'TEI')];
	const wrapper = mountCorporaPage(undefined, { formats });

	expect(wrapper.getComponent(FormatsTable).props('formats')).toEqual(formats);
	expect(wrapper.getComponent(FormatsTable).props('loading')).toBe(false);
	expect(privateTable(wrapper).props('loading')).toBe(true);
	info.resolve([corpus()]);
	await flushPromises();
	expect(privateTable(wrapper).props('corpora')).toEqual([corpus()]);
	expect(api.blacklabApi.getFormats).not.toHaveBeenCalled();
	wrapper.unmount();
});

test('shows a loading status during an in-app visit to the corpora page', async () => {
	const serverRequest = deferredRequest<NormalizedIndexBase[]>();
	api.blacklabApi.getCorpora.mockReturnValue(serverRequest.request);
	api.blacklabApi.getFormats.mockReturnValue(resolvedRequest([]));
	const pageBootstrap = createPageBootstrapContext();
	const wrapper = mountCorporaPage(pageBootstrap);

	expect(wrapper.get('[role="status"]').text()).toContain('corpora.loading');
	expect(pageBootstrap.contentReady.value).toBe(false);
	serverRequest.resolve([corpus()]);
	await flushPromises();

	expect(wrapper.find('[role="status"]').exists()).toBe(false);
	expect(pageBootstrap.contentReady.value).toBe(true);
	expect(wrapper.findComponent(CorpusTable).exists()).toBe(true);
	wrapper.unmount();
});

test('shows a server error after its initial request finishes', async () => {
	const serverRequest = deferredRequest<NormalizedIndexBase[]>();
	api.blacklabApi.getCorpora.mockReturnValue(serverRequest.request);
	const pageBootstrap = createPageBootstrapContext();
	const wrapper = mountCorporaPage(pageBootstrap);

	expect(pageBootstrap.contentReady.value).toBe(false);
	serverRequest.reject(new Error('offline'));
	await flushPromises();

	expect(wrapper.text()).toContain('offline');
	expect(pageBootstrap.contentReady.value).toBe(true);
	wrapper.unmount();
});

test('keeps the latest table refreshes loading and cancels active reads on unmount', async () => {
	const staleCorpora = deferredRequest<NormalizedIndexBase[]>(false);
	const currentCorpora = deferredRequest<NormalizedIndexBase[]>(false);
	const unmountedCorpora = deferredRequest<NormalizedIndexBase[]>(false);
	const staleFormats = deferredRequest<NormalizedFormat[]>(false);
	const currentFormats = deferredRequest<NormalizedFormat[]>(false);
	const unmountedFormats = deferredRequest<NormalizedFormat[]>(false);
	const wrapper = await mountPage();
	api.blacklabApi.getCorpora.mockReturnValueOnce(staleCorpora.request).mockReturnValueOnce(currentCorpora.request).mockReturnValueOnce(unmountedCorpora.request);
	api.blacklabApi.getFormats.mockReturnValueOnce(staleFormats.request).mockReturnValueOnce(currentFormats.request).mockReturnValueOnce(unmountedFormats.request);

	privateTable(wrapper).vm.$emit('create');
	await wrapper.vm.$nextTick();
	const createCorpus = wrapper.getComponent(ModalCreateCorpus);
	createCorpus.vm.$emit('create');
	createCorpus.vm.$emit('create');
	expect(staleCorpora.request.cancel).toHaveBeenCalledOnce();
	staleCorpora.resolve([corpus({ id: 'alice:stale', displayName: 'Stale' })]);
	await flushPromises();
	expect(privateTable(wrapper).props('loading')).toBe(true);
	expect(privateTable(wrapper).props('corpora')).toEqual([expect.objectContaining({ id: 'alice:corpus' })]);

	currentCorpora.resolve([corpus({ id: 'alice:z', displayName: 'Zulu' }), corpus({ id: 'alice:a', displayName: 'Alpha' })]);
	await flushPromises();
	expect(privateTable(wrapper).props('loading')).toBe(false);
	expect(
		privateTable(wrapper)
			.props('corpora')
			.map((value: NormalizedIndexBase) => value.displayName),
	).toEqual(['Alpha', 'Zulu']);

	privateTable(wrapper).vm.$emit('create');
	await wrapper.vm.$nextTick();
	wrapper.getComponent(ModalCreateCorpus).vm.$emit('create');
	wrapper.getComponent(FormatsTable).vm.$emit('create');
	await wrapper.vm.$nextTick();
	const createFormat = wrapper.getComponent(ModalCreateFormat);
	createFormat.vm.$emit('create');
	createFormat.vm.$emit('create');
	expect(staleFormats.request.cancel).toHaveBeenCalledOnce();
	staleFormats.resolve([format('alice:stale', 'Stale')]);
	await flushPromises();
	expect(wrapper.getComponent(FormatsTable).props('loading')).toBe(true);
	expect(wrapper.getComponent(FormatsTable).props('formats')).toEqual([format('alice:tei', 'TEI')]);

	currentFormats.reject(new Error('format refresh failed'));
	await flushPromises();
	expect(wrapper.getComponent(FormatsTable).props('loading')).toBe(false);
	expect(wrapper.text()).toContain('format refresh failed');

	createFormat.vm.$emit('create');
	wrapper.unmount();
	expect(unmountedCorpora.request.cancel).toHaveBeenCalledOnce();
	expect(unmountedFormats.request.cancel).toHaveBeenCalledOnce();
});
