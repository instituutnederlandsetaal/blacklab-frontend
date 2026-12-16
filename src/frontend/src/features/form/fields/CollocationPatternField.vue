<template>
	<div v-bind="field.rootAttrs">
		<p v-if="description" class="help-block">{{ description }}</p>
		<div class="btn-group blf-collocation-pattern-modes" role="group" :aria-label="$t('collocations.patternMode')">
			<button
				v-for="{ value: mode, labelKey } in modes"
				:key="mode"
				type="button"
				:class="['btn', state.mode === mode ? 'btn-primary active' : 'btn-default']"
				:aria-pressed="state.mode === mode"
				:disabled
				@click="selectMode(mode)"
			>
				{{ $t(labelKey) }}
			</button>
		</div>

		<div v-if="state.mode === 'simple'" class="blf-collocation-simple-pattern">
			<div class="form-group blf-collocation-simple-field">
				<label :for="`${htmlId}_annotation`">{{ $t('collocations.patternAnnotation') }}</label>
				<div class="blf-collocation-simple-control">
					<SelectPicker
						:data-id="`${htmlId}_annotation`"
						:data-name="`${htmlId}_annotation`"
						:options="annotationOptions"
						data-width="auto"
						data-menu-width="grow"
						data-class="btn-default blf-collocation-annotation-button"
						container="body"
						hideEmpty
						:disabled
						:model-value="state.simple.annotationId"
						@update:model-value="changeAnnotation"
					/>
					<FieldRenderer
						:field="simpleField"
						:model-value="state.simple.fieldState"
						:html-id="`${htmlId}_${state.simple.annotationId}`"
						:disabled
						@update:model-value="state = { ...state, simple: { ...state.simple, fieldState: $event } }"
					/>
				</div>
			</div>
		</div>

		<template v-else-if="state.mode === 'extended'">
			<Tabs
				v-if="tabs.length > 1"
				:tabs
				small
				wrap
				:aria-label="$t('collocations.patternAnnotation')"
				:model-value="activeGroup.value"
				@update:model-value="state = { ...state, extendedGroup: String($event) }"
			/>
			<div
				class="blf-collocation-extended"
				:id="tabId(htmlId, activeGroup.value, 'panel')"
				:role="tabs.length > 1 ? 'tabpanel' : undefined"
				:aria-labelledby="tabs.length > 1 ? tabId(htmlId, activeGroup.value) : undefined"
			>
				<FieldRenderer
					v-for="child in activeGroup.fields"
					:key="child.id"
					:field="child"
					:model-value="state.extended[child.id] ?? child.controller.createDefaultState(child, runtime.definition.context)"
					:html-id="`${htmlId}_extended_${child.id}`"
					:disabled
					@update:model-value="state = { ...state, extended: { ...state.extended, [child.id]: $event } }"
				/>
			</div>
		</template>

		<RawCqlField v-else :id="`${id}.expert`" :html-id="`${htmlId}_expert`" :model-value="state.expert" hide-label :disabled @update:model-value="state = { ...state, expert: $event }" />
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { simplePatternField, type CollocationPatternComponentProps, type CollocationPatternMode, type CollocationPatternState } from '@/features/form/fields/collocation-pattern-field';
import { useFormSystemRuntime } from '@/features/form/model/form-runtime-injection';
import { tabId } from '@/features/form/ui/tab-utils';

import { useFieldPresentation } from './field-presentation';

import { compileCql } from '@/shared/blacklab-query/compile';

import RawCqlField from '@/features/form/fields/RawCqlField.vue';
import FieldRenderer from '@/features/form/ui/FieldRenderer.vue';
import SelectPicker from '@/shared/options/SelectPicker.vue';
import Tabs from '@/shared/ui/Tabs.vue';

const props = defineProps<CollocationPatternComponentProps>();
const state = defineModel<CollocationPatternState>({ required: true });

const field = useFieldPresentation(props, { rootClass: 'blf-collocation-pattern-editor', formGroup: false });
const runtime = useFormSystemRuntime();
const activeCql = computed(() => {
	const { emissions } = runtime.value.cachedFieldValues(props);
	const pattern = emissions.find(entry => entry.name === 'patt' || entry.name === 'collpatt')?.value;
	return pattern ? (compileCql(pattern) ?? '') : '';
});
const modes = computed(() =>
	(
		[
			{ value: 'simple', labelKey: 'collocations.modes.simple' },
			{ value: 'extended', labelKey: 'search.extended.heading' },
			{ value: 'expert', labelKey: 'collocations.modes.expert' },
		] as const
	).filter(mode => mode.value !== 'extended' || props.extendedGroups.length),
);
const tabs = computed(() => props.extendedGroups.map(({ value, label }) => ({ value, label, id: tabId(props.htmlId, value), controls: tabId(props.htmlId, value, 'panel') })));
const activeGroup = computed(
	() =>
		props.extendedGroups.find(group => group.value === state.value.extendedGroup) ??
		props.extendedGroups.find(group => group.fields.some(child => Object.hasOwn(state.value.extended, child.id))) ??
		props.extendedGroups[0],
);
const simpleField = computed(() => simplePatternField(props, state.value.simple.annotationId));

function changeAnnotation(value: string | string[] | null) {
	const annotationId = Array.isArray(value) ? value[0] : value;
	if (!annotationId || annotationId === state.value.simple.annotationId) return;
	const child = simplePatternField(props, annotationId);
	state.value = {
		...state.value,
		simple: {
			annotationId,
			fieldState: child.controller.createDefaultState(child, runtime.value.definition.context),
		},
	};
}

function selectMode(mode: CollocationPatternMode) {
	if (props.disabled || mode === state.value.mode) return;
	let next = state.value;
	if (mode === 'extended' && next.mode === 'simple' && !Object.keys(next.extended).length && activeCql.value) {
		const { annotationId, fieldState } = next.simple;
		const group = props.extendedGroups.find(group => group.fields.some(child => child.id === annotationId));
		if (group) next = { ...next, extended: { [annotationId]: fieldState }, extendedGroup: group.value };
	}

	if (mode === 'expert' && !next.expert.trim()) {
		next = { ...next, expert: activeCql.value };
	}
	state.value = { ...next, mode };
}
</script>

<style lang="scss" scoped>
.blf-collocation-pattern-editor {
	display: grid;
	gap: 12px;
	min-width: 0;
	max-width: 100%;
}

.blf-collocation-extended {
	min-width: 0;

	> :deep(.blf-field:last-child) {
		margin-bottom: 0;
	}
}

.blf-collocation-pattern-modes {
	justify-self: start;
}

.blf-collocation-simple-pattern {
	min-width: 0;
}

.blf-collocation-simple-field {
	min-width: 0;
	margin-bottom: 0;
}

.blf-collocation-simple-control {
	display: flex;
	min-width: 0;

	> :deep(.combobox) {
		flex: none;
		max-width: min(40%, 18rem);
	}

	:deep(.blf-collocation-annotation-button) {
		border-top-right-radius: 0;
		border-bottom-right-radius: 0;
	}

	> :deep(.blf-field) {
		flex: 1 1 auto;
		min-width: 0;
		margin: 0;

		.form-control,
		.menu-button,
		.input-group > :first-child {
			border-left: 0;
			border-top-left-radius: 0;
			border-bottom-left-radius: 0;
		}
	}
}
</style>
