<template>
	<fieldset v-bind="field.rootAttrs">
		<legend v-if="showLabel" :class="field.labelClass">
			{{ displayName }}
		</legend>
		<div :class="field.controlsClass">
			<div v-for="(option, index) in options" :key="index" class="radio">
				<label :for="`${field.inputId}_${index}`" :title="optionText(option.title) || ''">
					<input
						type="radio"
						:value="option.value"
						:name="field.inputId"
						:id="`${field.inputId}_${index}`"
						:checked="modelValue === option.value"
						:disabled
						@click="emit('update:modelValue', ($event.target as HTMLInputElement).checked ? option.value : '')"
						@input.space="emit('update:modelValue', ($event.target as HTMLInputElement).checked ? option.value : '')"
					/>
					{{ optionLabel(option) }}
				</label>
			</div>
			<small v-if="description" class="help-block">{{ description }}</small>
			<Debug is="small" class="blf-field-debug">[{{ id }}]</Debug>
		</div>
	</fieldset>
</template>

<script setup lang="ts">
import { useFieldPresentation } from '../field-presentation';
import type { RadioFieldComponentProps, RadioFieldState } from './radio-field';

import { optionLabel, optionText } from '@/shared/options';

const props = withDefaults(defineProps<RadioFieldComponentProps>(), {
	showLabel: true,
});

const emit = defineEmits<{
	'update:modelValue': [value: RadioFieldState];
}>();

const field = useFieldPresentation(props);
</script>
