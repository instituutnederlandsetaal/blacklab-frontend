<template>
	<div v-bind="field.rootAttrs" :aria-busy="parsing">
		<p v-if="description" class="help-block">{{ description }}</p>
		<div class="btn-group blf-collocation-pattern-modes" role="group" :aria-label="$t('collocations.patternMode')">
			<button
				v-for="{ value: mode, labelKey } in modes"
				:key="mode"
				type="button"
				:class="['btn', state.mode === mode ? 'btn-primary active' : 'btn-default']"
				:aria-pressed="state.mode === mode"
				:disabled="disabled || parsing"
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
						:disabled="disabled || parsing"
						:model-value="state.simple.annotationId"
						@update:model-value="changeAnnotation"
					/>
					<FieldRenderer
						:field="simpleField"
						:model-value="state.simple.fieldState"
						:html-id="`${htmlId}_${state.simple.annotationId}`"
						:disabled="disabled || parsing"
						@update:model-value="state = { ...state, simple: { ...state.simple, fieldState: $event } }"
					/>
				</div>
			</div>
		</div>

		<QueryBuilderField
			v-else-if="state.mode === 'advanced'"
			:id="`${id}.advanced`"
			:html-id="`${htmlId}_advanced`"
			:model-value="state.advanced"
			:options
			:disabled="disabled || parsing"
			@update:model-value="state = { ...state, advanced: $event }"
		/>

		<RawCqlField
			v-else
			:id="`${id}.expert`"
			:html-id="`${htmlId}_expert`"
			:model-value="state.expert"
			hide-label
			:disabled="disabled || parsing"
			@update:model-value="state = { ...state, expert: $event }"
		/>

		<p v-if="parsing" class="help-block" aria-live="polite">{{ $t('collocations.preparingAdvanced') }}</p>
		<p v-else-if="parseError" class="text-danger" role="alert">{{ $t('collocations.advancedParseError') }}</p>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import { queryBuilderStateToPattern } from '@/features/cql-query-builder/model';
import { simplePatternField, type CollocationPatternComponentProps, type CollocationPatternMode, type CollocationPatternState } from '@/features/form/fields/collocation-pattern-field';
import { useFormSystemRuntime } from '@/features/form/model/form-runtime-injection';

import { useFieldPresentation } from './field-presentation';

import { compileCql } from '@/shared/blacklab-query/compile';

import QueryBuilderField from '@/features/form/fields/QueryBuilderField.vue';
import RawCqlField from '@/features/form/fields/RawCqlField.vue';
import FieldRenderer from '@/features/form/ui/FieldRenderer.vue';
import SelectPicker from '@/shared/options/SelectPicker.vue';

const props = defineProps<CollocationPatternComponentProps>();
const state = defineModel<CollocationPatternState>({ required: true });

const field = useFieldPresentation(props, { rootClass: 'blf-collocation-pattern-editor', formGroup: false });
const runtime = useFormSystemRuntime();
const activeCql = computed(() => {
	const { emissions } = runtime.value.cachedFieldValues(props);
	const pattern = emissions.find(entry => entry.name === 'patt' || entry.name === 'collpatt')?.value;
	return pattern ? (compileCql(pattern) ?? '') : '';
});
const modes: { value: CollocationPatternMode; labelKey: string }[] = [
	{ value: 'simple', labelKey: 'collocations.modes.simple' },
	{ value: 'advanced', labelKey: 'collocations.modes.advanced' },
	{ value: 'expert', labelKey: 'collocations.modes.expert' },
];
const parsing = ref(false);
const parseError = ref(false);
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

async function selectMode(mode: CollocationPatternMode) {
	if (props.disabled || parsing.value || mode === state.value.mode) return;
	parseError.value = false;
	let next = state.value;

	if (mode === 'advanced' && next.mode === 'simple' && !queryBuilderStateToPattern(next.advanced)) {
		const cql = activeCql.value;
		if (cql) {
			parsing.value = true;
			try {
				const advanced = await props.parsePattern(cql);
				if (!advanced) {
					parseError.value = true;
					return;
				}
				next = { ...next, advanced };
			} catch {
				parseError.value = true;
				return;
			} finally {
				parsing.value = false;
			}
		}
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

:deep(.blf-query-builder-field),
:deep(.bl-querybuilder-root),
:deep(.bl-token-container) {
	min-width: 0;
	max-width: 100%;
}

:deep(.bl-token-create) {
	position: sticky;
	right: 0;
	z-index: 1;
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
