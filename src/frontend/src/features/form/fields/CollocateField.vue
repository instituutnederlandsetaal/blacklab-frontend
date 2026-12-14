<template>
	<div v-bind="field.rootAttrs">
		<div class="checkbox">
			<label>
				<input
					type="checkbox"
					:disabled
					:checked="state.enabled"
					:aria-controls="`${htmlId}_pattern`"
					:aria-expanded="state.enabled"
					@change="state = { ...state, enabled: ($event.target as HTMLInputElement).checked }"
				/>
				{{ $t('collocations.restrictCollocate') }}
			</label>
		</div>
		<CollocationPatternField
			v-if="state.enabled"
			:id
			:html-id="`${htmlId}_pattern`"
			:disabled
			:annotation-options
			:options
			:parse-pattern
			:description="$t('collocations.singleTokenCollocateHelp')"
			:model-value="state.pattern"
			@update:model-value="state = { ...state, pattern: $event }"
		/>
		<p v-else class="help-block">{{ $t('collocations.anyCollocate') }}</p>
	</div>
</template>

<script setup lang="ts">
import type { CollocateComponentProps, CollocateState } from './collocation-pattern-field';
import { useFieldPresentation } from './field-presentation';

import CollocationPatternField from './CollocationPatternField.vue';

const props = defineProps<CollocateComponentProps>();
const state = defineModel<CollocateState>({ required: true });
const field = useFieldPresentation(props, { formGroup: false });
</script>
