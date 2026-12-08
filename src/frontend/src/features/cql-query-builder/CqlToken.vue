<template>
	<div class="panel panel-primary bl-token" :id="model.id">
		<!-- Token Header -->
		<div class="panel-heading">
			<button
				v-if="canMoveLeft"
				type="button"
				class="btn btn-xs btn-default"
				:title="$t('search.advanced.queryBuilder.token_head_move_left_title').toString()"
				:disabled
				@click="emit('move-token-left', model.id)"
			>
				<span class="glyphicon glyphicon-chevron-left"></span>
			</button>
			<button
				v-if="canMoveRight"
				type="button"
				class="btn btn-xs btn-default"
				:title="$t('search.advanced.queryBuilder.token_head_move_right_title').toString()"
				:disabled
				@click="emit('move-token-right', model.id)"
			>
				<span class="glyphicon glyphicon-chevron-right"></span>
			</button>

			<!-- CQL Preview -->
			<span :id="model.id + '_cql_preview'" class="bl-token-cql-preview">{{ tokenCql }}</span>

			<!-- Delete Button -->
			<button type="button" class="close" area-label="delete" :title="$t('search.advanced.queryBuilder.token_head_deleteButton_title').toString()" :disabled @click="emit('delete-token', model.id)">
				<span aria-hidden="true">&times;</span>
			</button>
		</div>

		<!-- Token Body -->
		<div class="panel-body" :id="model.id + '_panel_body'">
			<!-- Tabs -->
			<ul class="nav nav-tabs">
				<li :class="{ active: activeTab === 'attributes' }">
					<a role="button" @click="activeTab = 'attributes'">{{ $t('search.advanced.queryBuilder.body_tab_header_search') }}</a>
				</li>
				<li :class="{ active: activeTab === 'properties' }">
					<a role="button" @click="activeTab = 'properties'">{{ $t('search.advanced.queryBuilder.body_tab_header_properties') }}</a>
				</li>
			</ul>

			<!-- Tab Content -->
			<div class="tab-content">
				<!-- Attributes Tab -->
				<div :id="model.id + '_tab_attributes'" class="tab-pane" :class="{ active: activeTab === 'attributes' }" style="padding: 15px">
					<CqlAttributeGroup :is-root="true" :model-value="model.rootAttributeGroup" :options :disabled @update:model-value="model.rootAttributeGroup = $event" />
				</div>

				<!-- Properties Tab -->
				<div :id="model.id + '_tab_properties'" class="tab-pane" :class="{ active: activeTab === 'properties' }" style="padding: 15px">
					<div class="checkbox">
						<label :title="$t('search.advanced.queryBuilder.body_tab_properties_optional_title').toString()">
							<input type="checkbox" :id="model.id + '_property_optional'" v-model="model.properties.optional" :disabled />
							{{ $t('search.advanced.queryBuilder.body_tab_properties_optional') }}
						</label>
					</div>
					<div class="checkbox">
						<label :title="$t('search.advanced.queryBuilder.body_tab_properties_beginOfSentence_title').toString()">
							<input type="checkbox" :id="model.id + '_property_sentence_start'" v-model="model.properties.beginOfSentence" :disabled />
							{{ $t('search.advanced.queryBuilder.body_tab_properties_beginOfSentence') }}
						</label>
					</div>
					<div class="checkbox">
						<label :title="$t('search.advanced.queryBuilder.body_tab_properties_endOfSentence_title').toString()">
							<input type="checkbox" :id="model.id + '_property_sentence_end'" v-model="model.properties.endOfSentence" :disabled />
							{{ $t('search.advanced.queryBuilder.body_tab_properties_endOfSentence') }}
						</label>
					</div>
					<div class="input-group" style="width: 318px">
						<span class="input-group-addon">{{ $t('search.advanced.queryBuilder.body_tab_properties_repeats_label') }}</span>
						<input
							type="number"
							min="0"
							class="form-control"
							:id="model.id + '_property_repeats_min'"
							:value="model.properties.minRepeats"
							@change="updateRepeatBound($event, 'minRepeats')"
							:disabled
						/>
						<span class="input-group-addon" style="border-left-width: 0px; border-right-width: 0px">
							{{ $t('search.advanced.queryBuilder.body_tab_properties_repeats_to') }}
						</span>
						<input
							type="number"
							min="0"
							class="form-control"
							:id="model.id + '_property_repeats_max'"
							:value="model.properties.maxRepeats ?? ''"
							@change="updateRepeatBound($event, 'maxRepeats')"
							:disabled
						/>
						<span class="input-group-addon">{{ $t('search.advanced.queryBuilder.body_tab_properties_repeats_times') }}</span>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { useVModel } from '@vueuse/core';
import { computed, ref } from 'vue';

import { compileCql } from '@/features/form/model/compile/query-artifact';
import { sequence } from '@/features/form/model/types/form-query-ir';

import type { CqlTokenData, CqlQueryBuilderOptions } from './model';
import { tokenToPatternParts } from './model';

import CqlAttributeGroup from './CqlAttributeGroup.vue';

const props = withDefaults(
	defineProps<{
		options: CqlQueryBuilderOptions;
		modelValue: CqlTokenData;
		disabled?: boolean;
		canMoveLeft?: boolean;
		canMoveRight?: boolean;
	}>(),
	{
		canMoveLeft: false,
		canMoveRight: false,
	},
);

const emit = defineEmits<{
	'update:modelValue': [value: CqlTokenData];
	'move-token-left': [tokenId: string];
	'move-token-right': [tokenId: string];
	'delete-token': [tokenId: string];
}>();

const model = useVModel(props, 'modelValue', emit, {
	deep: true,
	passive: true,
	clone: true,
});

const activeTab = ref<'attributes' | 'properties'>('attributes');
const tokenCql = computed(() => {
	const pattern = sequence(tokenToPatternParts(model.value));
	return (pattern && compileCql(pattern)) ?? '[]';
});

function updateRepeatBound(event: Event, bound: 'minRepeats' | 'maxRepeats') {
	const input = event.target as HTMLInputElement;
	const properties = model.value.properties;
	const value = input.valueAsNumber;
	if (Number.isInteger(value) && value >= 0) {
		properties[bound] = value;
	} else if (input.value === '' && !input.validity.badInput) {
		if (bound === 'minRepeats') properties.minRepeats = 0;
		else properties.maxRepeats = null;
	}
	input.value = String(properties[bound] ?? '');
}
</script>

<style lang="scss">
/* Using original CSS classes from cql_querybuilder.scss - no additional styles needed */

.bl-token {
	display: inline-block; // Shrink-wrap to widest child (the body)
	margin: 0;

	> .panel-heading {
		display: flex;
		flex-wrap: nowrap;
		gap: 0.25em;
		width: 0; // Give header zero intrinsic width
		min-width: 100%; // But make it stretch to fill parent (body's width)

		.bl-token-cql-preview {
			flex: 1 1 0; // Allow the preview to grow and fill available space
			min-width: 0; // Critical: allows the flex item to shrink below content size
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}

	.nav-tabs > li:first-child > a {
		border-left: none !important;
	}

	.panel-body,
	.tab-content {
		padding: 0;
	}
}
</style>
