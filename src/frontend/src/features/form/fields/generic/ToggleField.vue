<template>
	<div v-bind="field.rootAttrs">
		<label><input :id="field.inputId" type="checkbox" :disabled v-model="state" /> {{ displayName }}</label>
	</div>
</template>

<script setup lang="ts">
import type { NamedFieldComponentProps } from '../../model/field-component-props';
import { useFieldPresentation } from '../field-presentation';

const props = defineProps<NamedFieldComponentProps<boolean>>();
const state = defineModel<boolean>({ required: true });
const field = useFieldPresentation(props, { rootClass: 'checkbox', formGroup: false });
</script>
