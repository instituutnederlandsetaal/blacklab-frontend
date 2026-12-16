import type { BLCollocationQuery } from '@/types/blacklabtypes';

import { isTagContext, parseCollocationContext } from './collocation-context';

// Direct links and form submissions must be executable under the same conditions.
export function collocationRequest({ colltype, patt, collpatt, context, within }: BLCollocationQuery & { patt?: string }) {
	if (colltype !== 'proximity') return { error: 'collocations.unsupportedType' };
	if (!patt?.trim()) return { error: 'collocations.keywordRequired' };
	const params = { colltype, patt, collpatt, within } as const;
	if (context === undefined) return { params };
	const window = parseCollocationContext(context);
	if (window === null) return { error: 'collocations.invalidContext' };
	if (within && isTagContext(window)) return { error: 'collocations.conflictingContext' };
	return { params: { ...params, context: window } };
}
