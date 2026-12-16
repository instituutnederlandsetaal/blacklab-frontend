import { toValue } from 'vue';

import type { SingleSelectFieldDefinition } from '@/features/form/fields/generic/select-field';
import { defineFieldController, type FieldControllerConfig } from '@/features/form/model/types/form-controllers';

import { checkSelection } from './validation';

import { anyToken } from '@/shared/blacklab-query/nodes';
import { findOption, optionLabel, optionText, optionValues, type OptionText } from '@/shared/options';
import { scalar } from '@/shared/persistence-codec';

export type ExploreAnnotationControllerConfig = {
	annotationLabels: Readonly<Record<string, OptionText>>;
	defaultAnnotationId: string | null;
	/** Stable and unique within the containing form. */
	persistKey: string;
};
type Config<Extra extends ExploreAnnotationControllerConfig = ExploreAnnotationControllerConfig> = FieldControllerConfig<SingleSelectFieldDefinition, Extra>;

function defaultState(config: Config): string {
	const values = optionValues(config.options);
	return (config.defaultAnnotationId && values.includes(config.defaultAnnotationId) ? config.defaultAnnotationId : values[0]) ?? '';
}

export function createExploreAnnotationController<Kind extends string, Extra extends ExploreAnnotationControllerConfig>(kind: Kind, frequency: boolean) {
	return defineFieldController<Kind, SingleSelectFieldDefinition, Extra>({
		kind,
		createDefaultState: defaultState,
		persistence: { key: config => config.persistKey, codec: scalar() },
		outputs: frequency ? ['patt', 'group'] : ['group'],
		collect(config, runtime, state, emit) {
			checkSelection(config.options, state, runtime);
			if (!state) return;
			if (frequency) emit('patt', anyToken());
			emit('group', [`hit:${state}`]);
			const option = findOption(config.options, state);
			return {
				label: toValue(config.displayName),
				summaryType: ['patt'],
				...(frequency ? { group: config.groupId } : {}),
				value: optionText(config.annotationLabels[state]) ?? optionLabel(option ?? state),
			};
		},
	});
}
