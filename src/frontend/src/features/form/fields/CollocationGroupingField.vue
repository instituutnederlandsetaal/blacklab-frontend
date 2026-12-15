<template>
	<SelectField
		:id
		:html-id
		:display-name="$t('collocations.annotation')"
		:options
		hide-empty
		layout="horizontal"
		:disabled
		:model-value="state.annotation"
		@update:model-value="annotation => typeof annotation === 'string' && (state = { ...state, annotation })"
	/>
	<ToggleField
		:id
		:html-id="`${htmlId}_sensitive`"
		:display-name="$t('collocations.sensitive')"
		:disabled
		:model-value="state.sensitive"
		@update:model-value="sensitive => (state = { ...state, sensitive })"
	/>
</template>

<script setup lang="ts">
import type { CollocationGroupingComponentProps, CollocationGroupingState } from './collocation-grouping-field';

import SelectField from './generic/SelectField.vue';
import ToggleField from './generic/ToggleField.vue';

defineOptions({ inheritAttrs: false });
defineProps<CollocationGroupingComponentProps>();
const state = defineModel<CollocationGroupingState>({ required: true });
</script>
