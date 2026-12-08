// @vitest-environment jsdom

import { createMockApi } from '@test/mocks/api';
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, expect, test, vi } from 'vitest';

import type { NormalizedFormat } from '@/types/apptypes';
import type { BLResponse, BLUser } from '@/types/blacklabtypes';

import { ApiError } from '@/shared/http/error';
import { CancelableRequest } from '@/shared/http/request';

import ModalCreateCorpus from '@/pages/corpora/ModalCreateCorpus.vue';
import SelectPicker from '@/shared/options/SelectPicker.vue';
import Modal from '@/shared/ui/Modal.vue';

let api: ReturnType<typeof createMockApi>;

function deferredRequest<T>() {
	let resolve!: (value: T) => void;
	let reject!: (cause: unknown) => void;
	const cancel = vi.fn();
	const request = new CancelableRequest<T>(
		new Promise<T>((resolvePromise, rejectPromise) => {
			resolve = resolvePromise;
			reject = rejectPromise;
		}),
		cancel,
	);
	return { cancel, reject, request, resolve };
}

function format(id: string, displayName: string, description: string, helpUrl: string | null = null) {
	return { id, displayName, description, helpUrl } as NormalizedFormat;
}

const publicFormats = [format('tei', 'Public TEI', 'Public description', 'https://example.com/public')];
const privateFormats = [format('alice:tei', 'Custom TEI', 'Custom description')];
const user: BLUser = { canCreateIndex: true, id: 'alice', loggedIn: true };
const response = { status: { code: 'SUCCESS', message: 'Created' } } as BLResponse;

function mountModal(overrides: Partial<{ publicFormats: NormalizedFormat[]; privateFormats: NormalizedFormat[]; loading: boolean; user: BLUser }> = {}) {
	return mount(ModalCreateCorpus, { props: { publicFormats, privateFormats, loading: false, user, ...overrides }, global: { plugins: [api] } });
}

async function enterCorpus(wrapper: ReturnType<typeof mountModal>, name = ' Raw / Corpus ', documentType = 'alice:tei') {
	await wrapper.get('#corpus_name').setValue(name);
	wrapper.getComponent(SelectPicker).vm.$emit('update:modelValue', documentType);
	await wrapper.vm.$nextTick();
}

beforeEach(() => {
	api = createMockApi();
});

test('preserves document format groups, labels, loading, and public-first selection', async () => {
	const duplicatePrivate = format('tei', 'Custom duplicate', 'Private duplicate description');
	const wrapper = mountModal({ loading: true, privateFormats: [duplicatePrivate, ...privateFormats] });
	const picker = wrapper.getComponent(SelectPicker);

	expect(picker.props('loading')).toBe(true);
	expect(picker.props('options')).toEqual([
		{
			label: 'Custom',
			options: [
				{ value: 'tei', label: 'Custom duplicate <small class="text-muted">tei</small>' },
				{ value: 'alice:tei', label: 'Custom TEI <small class="text-muted">alice:tei</small>' },
			],
		},
		{ label: 'Public', options: [{ value: 'tei', label: 'Public TEI <small class="text-muted">tei</small>' }] },
	]);

	picker.vm.$emit('update:modelValue', 'tei');
	await wrapper.vm.$nextTick();
	expect(wrapper.text()).toContain('Public description');
	expect(wrapper.get('a[target="_blank"]').attributes('href')).toBe('https://example.com/public');
});

test('validates name then format locally while keeping confirm available', async () => {
	const wrapper = mountModal();
	const modal = wrapper.getComponent(Modal);
	expect(modal.props('confirmEnabled')).toBe(true);

	modal.vm.$emit('confirm');
	await wrapper.vm.$nextTick();
	expect(wrapper.text()).toContain('Please enter a name for the corpus.');
	expect(api.blacklabApi.postCorpus).not.toHaveBeenCalled();

	await wrapper.get('#corpus_name').setValue('Corpus');
	modal.vm.$emit('confirm');
	await wrapper.vm.$nextTick();
	expect(wrapper.text()).toContain('Please select a document format.');
	expect(api.blacklabApi.postCorpus).not.toHaveBeenCalled();
});

test('sanitizes only the corpus id and emits create, success, then close', async () => {
	const create = deferredRequest<BLResponse>();
	const events: string[] = [];
	api.blacklabApi.postCorpus.mockReturnValue(create.request);
	const wrapper = mount(ModalCreateCorpus, {
		props: {
			publicFormats,
			privateFormats,
			loading: false,
			user,
			onClose: () => events.push('close'),
			onCreate: () => events.push('create'),
			onSuccess: (message: string) => events.push(`success:${message}`),
		},
		global: { plugins: [api] },
	});
	await enterCorpus(wrapper);
	wrapper.getComponent(Modal).vm.$emit('confirm');

	expect(api.blacklabApi.postCorpus).toHaveBeenCalledWith('alice:_Raw_Corpus_', ' Raw / Corpus ', 'alice:tei');
	create.resolve(response);
	await flushPromises();
	expect(events).toEqual(['create', 'success:Corpus " Raw / Corpus " created.', 'close']);
});

test('emits error then close and does not own the request lifetime', async () => {
	const create = deferredRequest<BLResponse>();
	const events: string[] = [];
	api.blacklabApi.postCorpus.mockReturnValue(create.request);
	const wrapper = mount(ModalCreateCorpus, {
		props: {
			publicFormats,
			privateFormats,
			loading: false,
			user,
			onClose: () => events.push('close'),
			onError: (message: string) => events.push(`error:${message}`),
		},
		global: { plugins: [api] },
	});
	await enterCorpus(wrapper, 'Corpus');
	wrapper.getComponent(Modal).vm.$emit('confirm');
	create.reject(new ApiError('Error', 'Creation failed', 'Error', 500));
	await flushPromises();
	expect(events).toEqual(['error:Could not create corpus "Corpus": Creation failed', 'close']);

	const pending = deferredRequest<BLResponse>();
	api.blacklabApi.postCorpus.mockReturnValue(pending.request);
	const pendingWrapper = mountModal();
	await enterCorpus(pendingWrapper, 'Pending');
	pendingWrapper.getComponent(Modal).vm.$emit('confirm');
	pendingWrapper.unmount();
	expect(pending.cancel).not.toHaveBeenCalled();
});
