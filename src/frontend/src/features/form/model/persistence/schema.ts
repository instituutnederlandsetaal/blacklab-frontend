import { getAllNodes } from '@/features/form/model/form-utils';
import { getFieldPersistKey, type FormRuntimeContext } from '@/features/form/model/types/form-controllers';
import type { FormIssue } from '@/features/form/model/types/form-output';
import type { FormFieldNode, FormNode } from '@/features/form/model/types/form-shape';

import { createScopedQueryCodec } from '@/shared/persistence-codec';

export const FORM_QUERY_KEYS = {
	formSelector: 'form',
	tabSelections: 'tab',
} as const;

export const formQueryCodec = createScopedQueryCodec({ prefix: 'f.', reservedKeys: Object.values(FORM_QUERY_KEYS) });

export type PersistenceSchema = {
	keys: ReadonlyMap<FormFieldNode, string>;
	issues: FormIssue[];
};

export function resolvePersistenceSchema(form: FormNode, context: FormRuntimeContext): PersistenceSchema {
	const claimed = new Map<string, FormFieldNode>();
	const keys = new Map<FormFieldNode, string>();
	const issues: FormIssue[] = [];
	for (const field of getAllNodes(form, 'field')) {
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
		keys.set(field, key);
	}
	return { keys, issues };
}
