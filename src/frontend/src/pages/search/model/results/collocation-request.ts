import { isEffectiveCollocationParameters } from '@/pages/search/model/results/result-types';
import type { BLSearchParameters } from '@/types/blacklabtypes';

import { isTagContext } from '@/shared/blacklab-query/collocation-context';

/**
 * CSV export and article highlighting require BCQL. BlackLab echoes the keyword
 * in summary.params.patt, so expand the pattern only for these two consumers.
 */
export function hitsParameters(params: BLSearchParameters): BLSearchParameters {
	if (!isEffectiveCollocationParameters(params) || !params.viewgroup) return params;
	const { collpatt = '[]', patt, context, within, colltype: _colltype, reltype: _reltype, scorertype: _scorertype, ...shared } = params;
	const tagContext = isTagContext(context);
	const [before, after = before] = tagContext || context === undefined ? [0] : String(context).split(':').map(Number);
	const tag = tagContext ? context : within;
	// meet() measures the keyword's position relative to the collocate.
	const offsets = before || after ? `,${-after || 1},${before || -1}` : tag ? '' : ',-1,1';
	return {
		...shared,
		context,
		patt: tag ? `meet_within(${collpatt}, ${patt}, <${tag}/>${offsets})` : `meet(${collpatt}, ${patt}${offsets})`,
	};
}
