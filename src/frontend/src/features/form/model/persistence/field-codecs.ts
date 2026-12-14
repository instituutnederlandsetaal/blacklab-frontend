import type { RangeFieldState } from '@/features/form/fields/generic/range-field';
import type { RangeMode } from '@/features/form/fields/generic/range-mode';
import type { FieldPersistenceContext } from '@/features/form/model/types/form-controllers';

import { findOption, type Options } from '@/shared/options';
import { array, bool, object, objectWithContext, scalar } from '@/shared/persistence-codec';

export function fieldObject<Config>() {
	return objectWithContext<FieldPersistenceContext<Config>>();
}

export const textPersistenceCodec = object({
	value: scalar().default('').atRoot(),
	caseSensitive: bool().default(false).at('c'),
})
	.default({ value: '', caseSensitive: false })
	.omitWhen(state => !state.value.trim() && !state.caseSensitive);

export type OptionsContext = FieldPersistenceContext<{ options: Options }>;

export const selectionPersistenceCodec = array(scalar<OptionsContext>())
	.default([])
	.refine((values, { config }) => {
		const unknown = values.filter(value => !findOption(config.options, value));
		return unknown.length ? `Cannot restore values no longer present in the current options: ${unknown.join(', ')}.` : undefined;
	});

export const rangeModePersistenceCodec = scalar().mapped({ strict: 's', permissive: 'p' });

export const rangePersistenceCodec = fieldObject<{ mode?: RangeMode | null }>()({
	low: scalar().default('').at('l'),
	high: scalar().default('').at('h'),
	mode: rangeModePersistenceCodec.at('m'),
})
	.default(({ config }) => ({ low: '', high: '', mode: config.mode ?? 'strict' }))
	.transform<RangeFieldState>({
		encode: (state, { config }) => ({ ...state, mode: config.mode ?? state.mode }),
		decode: (state, { config }) => ({ ...state, mode: config.mode ?? state.mode }),
	});
