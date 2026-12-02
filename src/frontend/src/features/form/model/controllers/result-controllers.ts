import type { SingleSelectFieldDefinition } from '@/features/form/fields/generic/select-field';
import { scalar, stringPersistenceCodec } from '@/features/form/model/controllers/persistence-codec';
import { defineFieldController, type FieldControllerConfig, type FieldControllerFor, type FieldPersistenceContext } from '@/features/form/model/types/form-controllers';
import type { FormOutputName } from '@/features/form/model/types/form-output';
import { groupDisplayModes } from '@/types/group-display-mode';

export type ResultControllerConfig = {
	defaultValue?: string | null;
	persistKey: string;
};
type ResultFieldConfig = FieldControllerConfig<SingleSelectFieldDefinition, ResultControllerConfig>;

function createOutputController<Kind extends string>(kind: Kind, output: Extract<FormOutputName, 'group' | 'sort'>): FieldControllerFor<Kind, SingleSelectFieldDefinition, ResultControllerConfig> {
	const codec = output === 'group' ? scalar() : stringPersistenceCodec(({ config }: FieldPersistenceContext<ResultFieldConfig>) => config.defaultValue ?? '');
	return defineFieldController<Kind, SingleSelectFieldDefinition, ResultControllerConfig>({
		kind,
		outputs: [output],
		createDefaultState: config => config.defaultValue ?? '',
		persistence: { key: config => config.persistKey, codec },
		collect: (_config, _runtime, state, emit) => emit(output, state ? [state] : null),
	});
}

export const resultGroupByController = createOutputController('result-group-by', 'group');
export const resultSortController = createOutputController('result-sort', 'sort');

export const resultGroupDisplayModeController = defineFieldController<'result-group-display-mode', SingleSelectFieldDefinition, ResultControllerConfig>({
	kind: 'result-group-display-mode',
	outputs: [],
	createDefaultState: config => config.defaultValue ?? '',
	persistence: {
		key: config => config.persistKey,
		codec: stringPersistenceCodec(({ config }: FieldPersistenceContext<ResultFieldConfig>) => config.defaultValue ?? ''),
	},
	collect() {},
	getResultPreset: (_config, _runtime, state) => groupDisplayModes.find(mode => mode === state) ?? null,
});
