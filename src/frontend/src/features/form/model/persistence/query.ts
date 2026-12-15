import type { NewFormState } from '../form-state';
import { encodeFieldState, type FormRuntimeContext } from '../types/form-controllers';
import type { CompiledFormResult, ScopedFormQuery } from '../types/form-result';
import type { PersistenceSchema } from './schema';

import { createScopedQueryCodec } from '@/shared/persistence-codec';

export const FORM_QUERY_PREFIX = 'f.';

export const FORM_QUERY_KEYS = {
	formSelector: 'form',
	tabSelections: 'tab',
} as const;

export const formQueryCodec = createScopedQueryCodec({ prefix: FORM_QUERY_PREFIX, reservedKeys: Object.values(FORM_QUERY_KEYS) });
export const FORM_SELECTOR_QUERY_KEY = formQueryCodec.key(FORM_QUERY_KEYS.formSelector);

// Compare editor state with the query being saved, including any restored overrides.
export function encodeFormQuery(result: Omit<CompiledFormResult, 'encoded'>, tabs: ReadonlySet<string>, fields: NewFormState['state'], context: FormRuntimeContext, schema: PersistenceSchema) {
	const { params, issues } = result;
	const encoded: ScopedFormQuery = { [FORM_SELECTOR_QUERY_KEY]: result.formId };
	if (tabs.size) encoded[formQueryCodec.key(FORM_QUERY_KEYS.tabSelections)] = [...tabs];
	issues.unshift(...schema.issues);
	for (const [field, key] of schema.keys) {
		try {
			const value = encodeFieldState(field, fields[field.id], context);
			if (value != null && value !== field.controller.persistence.fromQuery?.(params)) encoded[formQueryCodec.key(key)] = value;
		} catch (error) {
			issues.push({ severity: 'error', message: `Could not persist '${key}' for controller '${field.id}': ${error instanceof Error ? error.message : String(error)}` });
		}
	}
	return encoded;
}
