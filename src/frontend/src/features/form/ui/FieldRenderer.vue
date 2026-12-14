<template>
	<component :is="field.component" :key="field.id" v-bind="componentProps" />
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { createRenderedNodeProps } from '@/features/form/model/field-component-props';
import type { FormFieldNode } from '@/features/form/model/types/form-shape';

const props = defineProps<{
	field: FormFieldNode;
	modelValue: unknown;
	htmlId: string;
	disabled?: boolean;
}>();
const emit = defineEmits<{
	'update:modelValue': [value: unknown];
}>();

const componentProps = computed(() => ({
	...createRenderedNodeProps(props.field, ['component', 'controller', 'kind']),
	disabled: props.disabled,
	htmlId: props.htmlId,
	modelValue: props.modelValue,
	'onUpdate:modelValue': (value: unknown) => emit('update:modelValue', value),
}));
</script>
