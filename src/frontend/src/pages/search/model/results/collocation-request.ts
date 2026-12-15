import { isEffectiveCollocationParameters } from '@/pages/search/model/results/result-types';
import type { BLCollocationQuery, BLSearchParameters } from '@/types/blacklabtypes';

import { isTagContext, parseCollocationContext } from '@/shared/blacklab-query/collocation-context';

// Direct links and form submissions must be executable under the same conditions.
export function collocationRequest({ colltype, patt, collpatt, context, within }: BLCollocationQuery & { patt?: string }) {
	if (colltype !== 'proximity') return { error: 'collocations.unsupportedType' };
	if (!patt?.trim()) return { error: 'collocations.keywordRequired' };
	const window = parseCollocationContext(context);
	if (window == null) return { error: 'collocations.invalidContext' };
	if (within && isTagContext(window)) return { error: 'collocations.conflictingContext' };
	return { params: { colltype, patt, collpatt, context: window, within } } as const;
}

/**
 * CSV export and article highlighting require BCQL. BlackLab echoes the keyword
 * in summary.params.patt, so expand the pattern only for these two consumers.
 */
export function hitsParameters(params: BLSearchParameters): BLSearchParameters {
	if (!isEffectiveCollocationParameters(params) || !params.viewgroup) return params;
	const { collpatt = '[]', patt, context, within, colltype: _colltype, reltype: _reltype, scorertype: _scorertype, ...shared } = params;
	const tagContext = isTagContext(context);
	const [before, after = before] = tagContext ? [0] : String(context).split(':').map(Number);
	const tag = tagContext ? context : within;
	// meet() measures the keyword's position relative to the collocate.
	const offsets = before || after ? `,${-after || 1},${before || -1}` : tag ? '' : ',-1,1';
	return {
		...shared,
		context,
		patt: tag ? `meet_within(${collpatt}, ${patt}, <${tag}/>${offsets})` : `meet(${collpatt}, ${patt}${offsets})`,
	};
}
