import type { CompiledOutputs, FormOverrides } from '@/features/form/model/types/blacklab-params';
import type { ScopedFormQuery } from '@/features/form/model/types/form-result';

import { isTagContext, parseCollocationContext } from '@/shared/blacklab-query/collocation-context';
import { parseHitGrouping, serializeHitGrouping } from '@/shared/blacklab-query/hit-grouping';
import { createScopedQueryCodec } from '@/shared/persistence-codec';

export const FORM_QUERY_PREFIX = 'f.';

export const FORM_QUERY_KEYS = {
	formSelector: 'form',
	tabSelections: 'tab',
} as const;

export const formQueryCodec = createScopedQueryCodec({ prefix: FORM_QUERY_PREFIX, reservedKeys: Object.values(FORM_QUERY_KEYS) });
export const FORM_SELECTOR_QUERY_KEY = formQueryCodec.key(FORM_QUERY_KEYS.formSelector);
export const COLLOCATION_EXPERT_PREFIX = 'e:';

/** These controls can be restored directly from the BlackLab parameters in a submitted URL. */
export function collocationFieldValues(params: FormOverrides) {
	const fields = new Map<string, string>();

	if (params.patt) fields.set('coll:keyword', COLLOCATION_EXPERT_PREFIX + params.patt);
	if (params.collpatt) fields.set('coll:collocate', COLLOCATION_EXPERT_PREFIX + params.collpatt);
	// The distance editor can only represent a positive token window. Leave other values as raw overrides.
	const context = parseCollocationContext(params.context);
	if (context && !isTagContext(context)) fields.set('coll:context', String(context));
	if (params.group) fields.set('coll:group', params.group);
	// A submitted query without a boundary must stay document-wide even on corpora that default to sentences.
	if (params.patt || params.within != null) fields.set('coll:within', params.within ?? '');
	return fields;
}

/** Keep editor choices that can't be reconstructed from the submitted query. */
export function collocationDraft(encoded: ScopedFormQuery, params: FormOverrides) {
	const draft = { ...encoded };
	for (const [key, value] of collocationFieldValues(params)) {
		const name = formQueryCodec.key(key);
		if (draft[name] === value) delete draft[name];
	}
	return draft;
}

/** Preserve the original value for properties the restored controls cannot express. */
export function unmatchedOverrides(keys: readonly (keyof FormOverrides)[], baseline: CompiledOutputs, overrides: Readonly<FormOverrides>): FormOverrides {
	return Object.fromEntries(
		keys.flatMap(key => {
			const value = overrides[key];
			if (value === undefined || value === baseline[key]) return [];
			if (key === 'context' && parseCollocationContext(overrides.context) === baseline.context) return [];
			if (key === 'group' && typeof value === 'string') {
				const hit = parseHitGrouping(value);
				if (hit && serializeHitGrouping(hit.annotation, hit.sensitive) === baseline.group) return [];
			}
			return [[key, value]];
		}),
	);
}
