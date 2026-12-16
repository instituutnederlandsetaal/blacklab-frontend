import type { FormDraft } from '../compile/form';
import type { NewFormState } from '../form-state';
import { encodeFieldState, getFieldPersistKey, type FormRuntimeContext } from '../types/form-controllers';
import type { FormIssue } from '../types/form-output';
import type { ScopedFormQuery } from '../types/form-result';
import type { FormFieldNode } from '../types/form-shape';

import { createScopedQueryCodec } from '@/shared/persistence-codec';

export const FORM_QUERY_PREFIX = 'f.';

export const FORM_QUERY_KEYS = {
	formSelector: 'form',
	tabSelections: 'tab',
} as const;

export const formQueryCodec = createScopedQueryCodec({ prefix: FORM_QUERY_PREFIX, reservedKeys: Object.values(FORM_QUERY_KEYS) });
export const FORM_SELECTOR_QUERY_KEY = formQueryCodec.key(FORM_QUERY_KEYS.formSelector);

/** Resolve keys in graph order, keeping the first field for each key. */
export function persistenceFields(fields: Iterable<FormFieldNode>, context: FormRuntimeContext, issues: FormIssue[]) {
	const claimed = new Map<string, FormFieldNode>();
	for (const field of fields) {
		let key: unknown;
		try {
			key = getFieldPersistKey(field, context);
		} catch (error) {
			issues.push({ severity: 'error', message: `Could not resolve persistence key for '${field.id}': ${error instanceof Error ? error.message : String(error)}` });
			continue;
		}
		if (typeof key !== 'string' || !key) {
			issues.push({ severity: 'error', message: `Field '${field.id}' has an invalid form persistence key${typeof key === 'string' ? ` '${key}'` : ''}.` });
			continue;
		}
		if (formQueryCodec.isReserved(key)) {
			issues.push({ severity: 'error', message: `Field '${field.id}' uses reserved form persistence key '${key}'.` });
			continue;
		}
		const previous = claimed.get(key);
		if (previous) {
			issues.push({ severity: 'error', message: `Duplicate form persistence key '${key}' for '${field.id}' and '${previous.id}'.` });
			continue;
		}
		claimed.set(key, field);
	}
	return claimed;
}

export function encodeFormQuery(draft: FormDraft, state: NewFormState['state'], context: FormRuntimeContext, issues: FormIssue[]) {
	const { form, params, tabs } = draft;
	const encoded: ScopedFormQuery = { [FORM_SELECTOR_QUERY_KEY]: form.id };
	if (tabs.size) encoded[formQueryCodec.key(FORM_QUERY_KEYS.tabSelections)] = [...tabs];
	for (const [key, field] of persistenceFields(draft.fields.keys(), context, issues)) {
		try {
			const payload = encodeFieldState(field, state[field.id], context);
			if (payload == null) continue;

			// Compare against the final query so a draft hidden by an override survives a reload.
			const recoverable = field.controller.persistence.encodedValueFromQuery?.(params, field);
			if (payload !== recoverable) encoded[formQueryCodec.key(key)] = payload;
		} catch (error) {
			issues.push({ severity: 'error', message: `Could not persist '${key}' for controller '${field.id}': ${error instanceof Error ? error.message : String(error)}` });
		}
	}
	return encoded;
}
