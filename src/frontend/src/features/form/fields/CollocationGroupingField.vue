<template>
	<div v-bind="field.rootAttrs">
		<SelectField
			:id
			:html-id="`${htmlId}_annotation`"
			:display-name="$t('collocations.annotation')"
			:options
			hide-empty
			layout="horizontal"
			:disabled
			:model-value="state.annotation"
			@update:model-value="selectAnnotation"
		/>
		<ToggleField
			:id
			:html-id="`${htmlId}_sensitive`"
			:display-name="$t('collocations.sensitive')"
			:disabled
			:model-value="state.sensitive"
			@update:model-value="sensitive => (state = { ...state, sensitive })"
		/>
	</div>
</template>

<script setup lang="ts">
import type { CollocationGroupingComponentProps, CollocationGroupingState } from './collocation-grouping-field';
import { useFieldPresentation } from './field-presentation';

import SelectField from './generic/SelectField.vue';
import ToggleField from './generic/ToggleField.vue';

const props = defineProps<CollocationGroupingComponentProps>();
const state = defineModel<CollocationGroupingState>({ required: true });
const field = useFieldPresentation(props, { formGroup: false });

function selectAnnotation(annotation: string | string[]) {
	if (typeof annotation === 'string') state.value = { ...state.value, annotation };
}
</script>
