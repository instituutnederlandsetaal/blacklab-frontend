import type { BLCollocationScorer } from '@/types/blacklabtypes';

import type { Translate } from '@/shared/i18n';
import type { Option } from '@/shared/options';

export function collocationScorerOptions(translate: Translate): Option<BLCollocationScorer>[] {
	return [
		{ value: 'coll-dice', label: () => translate.$t('collocations.scorers.dice') },
		{ value: 'coll-salience', label: () => translate.$t('collocations.scorers.salience') },
	];
}
