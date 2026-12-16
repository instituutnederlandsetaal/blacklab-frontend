<template>
	<div
		v-if="getIssue"
		class="blf-field-renderer"
		:class="[field.class, issue && `has-${issue.severity}`]"
		:style="field.style"
		:role="issue ? 'group' : undefined"
		:aria-invalid="issue?.severity === 'error' || undefined"
		:aria-describedby="issue ? `${htmlId}_feedback` : undefined"
	>
		<component :is="field.component" :key="field.id" v-bind="componentProps" />
		<span :id="`${htmlId}_feedback`" aria-live="polite" :class="{ 'help-block': issue }">{{ issue?.message }}</span>
	</div>
	<component v-else :is="field.component" :key="field.id" v-bind="componentProps" />
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { createRenderedNodeProps } from '@/features/form/model/field-component-props';
import type { FormIssue } from '@/features/form/model/types/form-output';
import type { FormFieldNode } from '@/features/form/model/types/form-shape';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
	field: FormFieldNode;
	modelValue: unknown;
	htmlId: string;
	disabled?: boolean;
	/** Embedded editors report validation through their owning graph field. */
	getIssue?: () => FormIssue | undefined;
}>();
const emit = defineEmits<{
	'update:modelValue': [value: unknown];
}>();

const issue = computed(() => (props.disabled ? undefined : props.getIssue?.()));

const componentProps = computed(() => ({
	...createRenderedNodeProps(props.field, props.getIssue ? ['component', 'controller', 'kind', 'class', 'style'] : ['component', 'controller', 'kind']),
	disabled: props.disabled,
	htmlId: props.htmlId,
	modelValue: props.modelValue,
	'onUpdate:modelValue': (value: unknown) => emit('update:modelValue', value),
}));
</script>
