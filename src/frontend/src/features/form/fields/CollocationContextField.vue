<template>
	<div v-bind="field.rootAttrs">
		<div class="blf-dual-input">
			<div v-for="side in contextSides" :key="side">
				<label :for="`${htmlId}_${side}`">{{ $t(side === 'before' ? 'collocations.before' : 'collocations.after') }}</label>
				<input
					:id="`${htmlId}_${side}`"
					class="form-control"
					type="number"
					min="0"
					:max="MAX_COLLOCATION_DISTANCE"
					step="1"
					required
					:disabled
					:value="state[side]"
					@input="state = { ...state, [side]: Number(($event.target as HTMLInputElement).value) }"
				/>
			</div>
		</div>
		<p v-if="state.before + state.after === 0" class="text-danger" role="alert">{{ $t('collocations.contextRequired') }}</p>
	</div>
</template>

<script setup lang="ts">
import type { FieldComponentProps } from '../model/field-component-props';
import type { CollocationContextState } from './collocation-context-field';
import { useFieldPresentation } from './field-presentation';

import { MAX_COLLOCATION_DISTANCE } from '@/shared/blacklab-query/collocation-context';

const props = defineProps<FieldComponentProps<CollocationContextState>>();
const state = defineModel<CollocationContextState>({ required: true });
const field = useFieldPresentation(props);
const contextSides = ['before', 'after'] as const;
</script>
