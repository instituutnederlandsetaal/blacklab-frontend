import { describe, expect, test, vi } from 'vitest';
import { computed, ref } from 'vue';

import { filterTextController } from '@/features/form/model/controllers/metadata-filter-controller';
import { FieldError } from '@/features/form/model/types/form-controllers';

import { TestTextField, createTestBuilder, createTestRuntime, testTextController } from './helpers';

import TextField from '@/features/form/fields/generic/TextField.vue';
import ContainerRenderer from '@/features/form/ui/ContainerRenderer.vue';

describe('live summary compilation', () => {
	test('normalizes summary types from the controller output contract', () => {
		const builder = createTestBuilder();
		const explicitController = {
			...testTextController,
			collect: () => [
				{ label: 'Explicit', value: 'value', summaryType: ['filter'] },
				{ label: 'Explicitly frontend only', value: 'value', summaryType: [] },
			],
		} satisfies typeof testTextController;
		const noOutputController = {
			...testTextController,
			outputs: [],
			collect: () => ({ label: 'Frontend only', value: 'value' }),
		} satisfies typeof testTextController;
		const explicit = builder.newField('summary.explicit', explicitController, TestTextField, { annotationId: 'explicit', displayName: 'Explicit' });
		const inherited = builder.newField('summary.inherited', testTextController, TestTextField, { annotationId: 'inherited', displayName: 'Inherited' });
		const frontendOnly = builder.newField('summary.frontend', noOutputController, TestTextField, { annotationId: 'frontend', displayName: 'Frontend only' });
		const form = builder.newForm('summary.form', ContainerRenderer, {}).addChildren(explicit, inherited, frontendOnly);
		const runtime = createTestRuntime(builder);
		runtime.state.state.value[inherited.id] = { value: 'value' };

		expect(runtime.draft(form.id).summaries).toEqual([
			{ label: 'Explicit', value: 'value', summaryType: ['filter'] },
			{ label: 'Explicitly frontend only', value: 'value', summaryType: [] },
			{ label: 'Inherited', value: 'value', summaryType: ['patt'] },
			{ label: 'Frontend only', value: 'value', summaryType: [] },
		]);
	});

	test('reuses field values across forms and defers persistence and presets until submission', () => {
		const collect = vi.fn(filterTextController.collect);
		const key = vi.fn(filterTextController.persistence.key);
		const getResultPreset = vi.fn(() => 'table' as const);
		const controller = { ...filterTextController, collect, persistence: { ...filterTextController.persistence, key }, getResultPreset };
		const builder = createTestBuilder();
		const author = builder.newField('author', controller, TextField, { metadataFieldId: 'author', displayName: 'Author' });
		const simple = builder.newForm('simple', ContainerRenderer, {}).addChildren(author);
		const extended = builder.newForm('extended', ContainerRenderer, {}).addChildren(author);
		const runtime = createTestRuntime(builder);
		runtime.state.state.value[author.id] = { value: 'Austen' };

		expect(runtime.cachedFieldValues(author).emissions).toHaveLength(1);
		const overview = runtime.filterOverview(simple.id);
		expect(overview.params.filter).toBe('author:(Austen)');
		overview.summaries[0].label = 'Changed by caller';
		const draft = runtime.draft(extended.id);
		expect(draft.summaries).toEqual([{ label: 'Author', value: 'Austen', summaryType: ['filter'] }]);
		expect(key).not.toHaveBeenCalled();
		expect(getResultPreset).not.toHaveBeenCalled();

		expect(runtime.createSubmission(draft)).toMatchObject({ params: { filter: 'author:(Austen)' }, encoded: { 'f.author': 'Austen' }, resultPreset: 'table' });
		expect(collect).toHaveBeenCalledOnce();
	});

	test('a shared field reports a warning once and contributes its preset only after correction', () => {
		const builder = createTestBuilder();
		const controller = {
			...testTextController,
			collect(config, context, state, emit) {
				if (!state.value) throw new FieldError('Empty word', 'warning');
				return testTextController.collect(config, context, state, emit);
			},
			getResultPreset: () => 'table',
		} satisfies typeof testTextController;
		const word = builder.newField('word', controller, TestTextField, { annotationId: 'word', displayName: 'Word' });
		const nested = builder.newContainer('nested', ContainerRenderer, {}).addChildren(word);
		const sequence = builder.newContainer('sequence', ContainerRenderer, { combine: 'sequence' }).addChildren(word, nested);
		const form = builder.newForm('form', ContainerRenderer, {}).addChildren(sequence);
		const runtime = createTestRuntime(builder);
		const snapshot = runtime.compile(form.id);
		const warning = { fieldId: word.id, severity: 'warning', message: 'Empty word' };
		expect(snapshot.issues).toEqual([warning]);
		expect(snapshot.resultPreset).toBeUndefined();

		snapshot.issues[0].message = 'Changed by caller';
		expect(runtime.cachedFieldValues(word).issues).toEqual([warning]);
		runtime.state.state.value[word.id] = { value: 'water' };
		expect(runtime.compile(form.id)).toMatchObject({
			issues: [],
			resultPreset: 'table',
			params: { patt: '[word="water"] [word="water"]' },
			summaries: [{ label: 'Word', value: 'water' }],
		});
	});

	test('only query-producing tabs invalidate the draft and they reuse field values', () => {
		const collect = vi.fn(testTextController.collect);
		const builder = createTestBuilder();
		const field = builder.newField('word', { ...testTextController, collect }, TestTextField, { annotationId: 'word', displayName: 'Word' });
		const alternate = builder.newContainer('alternate', ContainerRenderer, {});
		const layout = builder.newContainer('layout', ContainerRenderer, { mode: 'tabs' }).addChildren(field, alternate);
		const queryTabs = builder.newContainer('query', ContainerRenderer, { mode: 'tabs' });
		queryTabs.prependChild(builder.newContainer('other', ContainerRenderer, {}), { outputWhenActive: emit => emit('searchfield', 'other') });
		queryTabs.prependChild(layout, { outputWhenActive: emit => emit('searchfield', 'contents') });
		const form = builder.newForm('form', ContainerRenderer, {}).addChildren(queryTabs);
		const runtime = createTestRuntime(builder);
		const draft = computed(() => runtime.draft(form.id));
		const initial = draft.value;
		expect(initial.params.searchfield).toBe('contents');

		runtime.state.uiState.value[layout.id] = alternate.id;
		expect(draft.value).toBe(initial);

		runtime.state.uiState.value[queryTabs.id] = 'other';
		expect(draft.value.params.searchfield).toBe('other');
		expect(collect).toHaveBeenCalledOnce();
	});

	test('live summaries recollect edited fields and localized labels, but not raw overrides', () => {
		const collect = vi.fn(testTextController.collect);
		const label = ref('Word');
		const builder = createTestBuilder();
		const form = builder.newForm('form', ContainerRenderer, {});
		const controller = { ...testTextController, collect };
		form.addChildren(
			builder.newField('word', controller, TestTextField, { annotationId: 'word', displayName: () => label.value }),
			builder.newField('lemma', controller, TestTextField, { annotationId: 'lemma', displayName: 'Lemma' }),
		);
		const runtime = createTestRuntime(builder);
		runtime.state.state.value.word = { value: 'water' };
		runtime.state.state.value.lemma = { value: 'fire' };
		const draft = computed(() => runtime.draft(form.id));
		expect(draft.value.params.patt).toBe('[word="water" & lemma="fire"]');
		expect(collect).toHaveBeenCalledTimes(2);
		collect.mockClear();

		(runtime.state.state.value.word as { value: string }).value = 'ice';
		expect(draft.value.params.patt).toBe('[word="ice" & lemma="fire"]');
		expect(collect).toHaveBeenCalledOnce();
		collect.mockClear();

		runtime.state.state.value.lemma = { value: 'steam' };
		expect(draft.value.params.patt).toBe('[word="ice" & lemma="steam"]');
		expect(collect).toHaveBeenCalledOnce();
		collect.mockClear();

		label.value = 'Woord';
		expect(draft.value.summaries[0].label).toBe('Woord');
		expect(collect).toHaveBeenCalledOnce();
		collect.mockClear();

		draft.value.summaries[0].label = 'Changed by caller';
		draft.value.summaries[0].summaryType = ['filter'];
		runtime.state.rawOverrides.value.patt = '[word="override"]';
		expect(draft.value.params.patt).toBe('[word="override"]');
		expect(draft.value.summaries[0]).toMatchObject({ label: 'Woord', summaryType: ['patt'] });
		expect(collect).not.toHaveBeenCalled();

		runtime.reset();
		expect(draft.value.summaries).toEqual([]);
		expect(collect).toHaveBeenCalledTimes(2);
	});
});
