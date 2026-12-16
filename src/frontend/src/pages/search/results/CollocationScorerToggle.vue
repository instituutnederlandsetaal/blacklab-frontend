<template>
	<div class="collocation-scorer">
		<span>{{ $t('collocations.scorer') }}:</span>
		<div class="btn-group" role="group" :aria-label="$t('collocations.scorer').toString()">
			<button
				v-for="option in options"
				:key="option.value"
				type="button"
				class="btn btn-default btn-sm"
				:class="{ active: model === option.value }"
				:disabled
				:aria-pressed="model === option.value"
				@click="model = option.value"
			>
				{{ optionLabel(option) }}
			</button>
		</div>
	</div>
</template>

<script setup lang="ts">
import { collocationScorerOptions } from '@/pages/search/model/collocation-scorers';
import type { BLCollocationScorer } from '@/types/blacklabtypes';

import { useI18n } from '@/shared/i18n';
import { optionLabel } from '@/shared/options';

withDefaults(defineProps<{ disabled?: boolean }>(), { disabled: false });
const model = defineModel<BLCollocationScorer>({ required: true });
const options = collocationScorerOptions(useI18n());
</script>

<style lang="scss" scoped>
.collocation-scorer {
	display: flex;
	align-items: center;
	gap: 6px;
}
</style>
