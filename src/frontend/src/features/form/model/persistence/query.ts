import { createScopedQueryCodec } from '@/shared/persistence-codec';

export const FORM_QUERY_PREFIX = 'f.';

export const FORM_QUERY_KEYS = {
	formSelector: 'form',
	tabSelections: 'tab',
} as const;

export const formQueryCodec = createScopedQueryCodec({ prefix: FORM_QUERY_PREFIX, reservedKeys: Object.values(FORM_QUERY_KEYS) });
export const FORM_SELECTOR_QUERY_KEY = formQueryCodec.key(FORM_QUERY_KEYS.formSelector);

/** These controls can be restored directly from the BlackLab parameters in a submitted URL. */
export function collocationFieldValues(params: { context?: number | string | null; annotation?: string; within?: string; sensitive?: boolean }) {
	const fields = new Map<string, string>();

	if (params.context != null) fields.set('coll:context', String(params.context));
	if (params.annotation != null) fields.set('coll:annotation', params.annotation);
	if (params.within != null) fields.set('coll:within', params.within);
	if (params.sensitive != null) fields.set('coll:sensitive', params.sensitive ? '1' : '0');
	return fields;
}
