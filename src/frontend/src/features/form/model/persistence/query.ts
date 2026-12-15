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
export function collocationFieldValues(params: { patt?: string; collpatt?: string; context?: number | string | null; annotation?: string; within?: string; sensitive?: boolean }) {
	const fields = new Map<string, string>();

	if (params.patt) fields.set('coll:keyword', COLLOCATION_EXPERT_PREFIX + params.patt);
	if (params.collpatt) fields.set('coll:collocate', COLLOCATION_EXPERT_PREFIX + params.collpatt);
	if (params.context != null) fields.set('coll:context', String(params.context));
	if (params.annotation != null) fields.set('coll:annotation', params.annotation);
	// A submitted query without a boundary must stay document-wide even on corpora that default to sentences.
	if (params.patt || params.within != null) fields.set('coll:within', params.within ?? '');
	if (params.sensitive != null) fields.set('coll:sensitive', params.sensitive ? '1' : '0');
	return fields;
}
