import { toValue } from 'vue';

import type { SingleSelectFieldDefinition } from '@/features/form/fields/generic/select-field';
import { defineFieldController, type FieldControllerConfig } from '@/features/form/model/types/form-controllers';

import { checkSelection } from './validation';

import { findOption, optionLabel, optionValues } from '@/shared/options';
import { scalar } from '@/shared/persistence-codec';

export type ParallelSourceControllerConfig = {
	defaultSource: string | null;
	/** Stable and unique within the containing form. */
	persistKey: string;
};
type ParallelSourceFieldConfig = FieldControllerConfig<SingleSelectFieldDefinition, ParallelSourceControllerConfig>;

function defaultState(config: ParallelSourceFieldConfig): string {
	const values = optionValues(config.options);
	const source = config.defaultSource && values.includes(config.defaultSource) ? config.defaultSource : (values[0] ?? null);
	return source ?? '';
}

/** Source-version selector for Explore forms; it contributes no CQL pattern. */
export const parallelSourceController = defineFieldController<'parallel-source', SingleSelectFieldDefinition, ParallelSourceControllerConfig>({
	kind: 'parallel-source',
	createDefaultState: defaultState,
	persistence: { key: config => config.persistKey, codec: scalar().default('') },
	outputs: ['searchfield'],
	collect(config, runtime, state, emit) {
		checkSelection(config.options, state, runtime);
		if (!state) return;
		emit('searchfield', state);
		const option = findOption(config.options, state);
		return { label: toValue(config.displayName), value: optionLabel(option ?? state) };
	},
});
