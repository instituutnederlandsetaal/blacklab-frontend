import type { AnyFormTarget } from '../targets';
import type { FormOverrides } from '../types/blacklab-params';
import type { CompiledFormResult, CompiledFormSummary } from '../types/form-result';

import { createScopedQueryCodec } from '@/shared/persistence-codec';

export const FORM_QUERY_PREFIX = 'f.';

export const FORM_QUERY_KEYS = {
	formSelector: 'form',
	tabSelections: 'tab',
} as const;

export const formQueryCodec = createScopedQueryCodec({ prefix: FORM_QUERY_PREFIX, reservedKeys: Object.values(FORM_QUERY_KEYS) });
export const FORM_SELECTOR_QUERY_KEY = formQueryCodec.key(FORM_QUERY_KEYS.formSelector);

/** Only query outputs can replace compiled values. Result presets always come from the current form. */
export function applyOverrides<T extends CompiledFormSummary>(target: AnyFormTarget, result: T, overrides: FormOverrides): T {
	for (const key of target.queryOutputs) {
		if (overrides[key] !== undefined) Object.assign(result.params, { [key]: overrides[key] });
	}
	return result;
}

export function submittedFormResult(target: AnyFormTarget, result: CompiledFormResult, overrides: FormOverrides) {
	applyOverrides(target, result, overrides);
	for (const output of target.requiredOutputs ?? []) {
		if (!(output in result.params)) result.issues.push({ severity: 'error', message: `Required output '${output}' is missing.` });
	}
	return result;
}
