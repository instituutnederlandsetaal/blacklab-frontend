<template>
	<fieldset class="blf-collocation-section">
		<legend>{{ toValue(title) }}</legend>
		<ContainerRenderer v-bind="props" />
	</fieldset>
</template>

<script setup lang="ts">
import { toValue } from 'vue';

import type { ImplicitContainerComponentProps } from '../model/types';

import ContainerRenderer from './ContainerRenderer.vue';

const props = defineProps<ImplicitContainerComponentProps>();
</script>

<style scoped>
.blf-collocation-section {
	min-width: 0;
	padding: 16px;
	border: 1px solid #ddd;
	border-radius: 4px;
}
legend {
	width: auto;
	margin: 0 0 8px;
	padding: 0 6px;
	font-size: 18px;
}
</style>
