import { toValue } from 'vue';

import { rangeInputType, type RangeFieldState, type RangeFieldDefinition } from '@/features/form/fields/generic/range-field';

import { FieldError, type FormRuntimeContext } from '../types/form-controllers';

import { findOption, type Options } from '@/shared/options';

export function checkSelection(options: Options, value: string | string[], runtime: FormRuntimeContext) {
	const unavailable = (Array.isArray(value) ? value : [value]).filter(item => item && !findOption(options, item));
	if (unavailable.length) throw new FieldError(runtime.translate.$t('queryForm.unavailable', { values: unavailable.join(', ') }));
}

export function checkRange(config: RangeFieldDefinition['nodeProps'], runtime: FormRuntimeContext, state: RangeFieldState) {
	const { low, high } = state;
	const numeric = rangeInputType(config) === 'number';
	if (numeric && [low, high].some(value => value.trim() && !Number.isFinite(Number(value))))
		throw new FieldError(runtime.translate.$t('queryForm.invalidNumber', { field: toValue(config.displayName) }));
	if (low.trim() && high.trim() && Number(low) > Number(high)) throw new FieldError(runtime.translate.$t('queryForm.reversedRange', { field: toValue(config.displayName) }));
}
