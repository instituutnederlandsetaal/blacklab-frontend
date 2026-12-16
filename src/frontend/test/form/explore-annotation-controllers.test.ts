import { describe, expect, test } from 'vitest';

import { frequencyAnnotationController } from '@/features/form/model/controllers/explore-frequency-controller';
import { ngramGroupAnnotationController } from '@/features/form/model/controllers/explore-ngram-group-controller';
import type { AnyFieldController } from '@/features/form/model/types/form-controllers';
import type { FormEmission } from '@/features/form/model/types/form-output';

import { createTestContext } from './helpers';

const runtime = createTestContext();
const config = {
	annotationLabels: { lemma: () => 'Localized lemma' },
	defaultAnnotationId: 'lemma',
	displayName: () => 'Annotation',
	groupId: 'Explore',
	id: 'annotation',
	kind: 'field',
	options: [
		{ value: 'word', label: () => 'Word option' },
		{ value: 'lemma', label: 'Lemma option' },
	],
	persistKey: 'annotation',
} as const;

function collect(controller: AnyFieldController, state: string) {
	const emissions: FormEmission[] = [];
	const summary = controller.collect(config as never, runtime, state, (name, value) => emissions.push({ name, value } as FormEmission));
	return { emissions, summary };
}

describe('Explore annotation controllers', () => {
	test('keep distinct kinds and mode-specific outputs', () => {
		expect(frequencyAnnotationController.kind).toBe('explore-frequency-annotation');
		expect(ngramGroupAnnotationController.kind).toBe('explore-ngram-group-annotation');
		expect(frequencyAnnotationController.outputs).toEqual(['patt', 'group']);
		expect(ngramGroupAnnotationController.outputs).toEqual(['group']);
	});

	test.each([frequencyAnnotationController, ngramGroupAnnotationController])('uses a configured default and falls back from stale or absent selections', controller => {
		expect(controller.createDefaultState(config as never, runtime)).toBe('lemma');
		expect(controller.createDefaultState({ ...config, defaultAnnotationId: 'removed' } as never, runtime)).toBe('word');
		expect(controller.createDefaultState({ ...config, defaultAnnotationId: null, options: [] } as never, runtime)).toBe('');
	});

	test('frequency emits a pattern and groups the summary with the localized label', () => {
		expect(collect(frequencyAnnotationController, 'lemma')).toEqual({
			emissions: [
				{ name: 'patt', value: { type: 'cql-any-token' } },
				{ name: 'group', value: ['hit:lemma'] },
			],
			summary: { label: 'Annotation', summaryType: ['patt'], group: 'Explore', value: 'Localized lemma' },
		});
	});

	test('N-grams emit only grouping and fall back to the option label', () => {
		expect(collect(ngramGroupAnnotationController, 'word')).toEqual({
			emissions: [{ name: 'group', value: ['hit:word'] }],
			summary: { label: 'Annotation', summaryType: ['patt'], value: 'Word option' },
		});
	});

	test.each([frequencyAnnotationController, ngramGroupAnnotationController])('omits empty selections', controller => {
		expect(collect(controller, '')).toEqual({ emissions: [], summary: undefined });
	});
});
