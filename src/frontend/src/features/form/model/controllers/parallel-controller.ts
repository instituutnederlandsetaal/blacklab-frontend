import {
	createDefaultParallelChildState,
	createDefaultParallelFieldState,
	parallelAnnotatedFieldLabel,
	type ParallelFieldConfig,
	type ParallelFieldDefinition,
} from '@/features/form/fields/parallel-field';
import type { ParallelFieldState } from '@/features/form/fields/parallel-field';
import {
	defineFieldController,
	encodeFieldState,
	gatherPattern,
	restoreFieldState,
	type FieldPersistenceContext,
	type FieldControllerProps,
	type FormRuntimeContext,
} from '@/features/form/model/types/form-controllers';
import type { SummaryInput } from '@/features/form/model/types/form-output';

import { parallelQuery, parallelQueryTarget, type CqlPatternNode } from '@/shared/blacklab-query/nodes';
import { findOption, optionLabel } from '@/shared/options';
import { array, keyed, scalar } from '@/shared/persistence-codec';

/** Apply the child template's default state before gathering a parallel branch. */
function getParallelChildPattern(config: FieldControllerProps<ParallelFieldConfig>, runtime: FormRuntimeContext, state: unknown): CqlPatternNode | null {
	return gatherPattern(config.childFieldTemplate, state ?? createDefaultParallelChildState(config, runtime), runtime);
}

function summarizeParallelChild(config: FieldControllerProps<ParallelFieldConfig>, runtime: FormRuntimeContext, state: unknown, emit: (summary: SummaryInput) => void): void {
	config.childFieldTemplate.controller.summarize?.(config.childFieldTemplate, runtime, state ?? createDefaultParallelChildState(config, runtime), summary =>
		emit({
			...summary,
			summaryType: summary.summaryType ?? config.childFieldTemplate.controller.outputs,
		}),
	);
}

export function restoreCanonicalPatternInParallelField(
	config: FieldControllerProps<ParallelFieldConfig>,
	runtime: FormRuntimeContext,
	canonicalPattern: string,
	canonicalSearchfield: string | null | undefined,
): ParallelFieldState | null {
	const defaultState = createDefaultParallelFieldState(config, runtime);
	const source = config.fieldOptions.some(option => option.id === canonicalSearchfield) ? canonicalSearchfield : defaultState.source;
	if (!source) return null;
	return {
		...defaultState,
		source,
		childStates: { ...defaultState.childStates, [source]: canonicalPattern },
	};
}

// The first branch is the source. Keep every selected target, including unrestricted ones.
const branchCodec = keyed(scalar(), ':');
const parallelPersistenceCodec = array(scalar<FieldPersistenceContext<ParallelFieldConfig>>(), ';')
	.default([])
	.transform<ParallelFieldState>({
		encode(state, context) {
			const { config, runtime } = context;
			if (!state.source) return [];
			const branches = [state.source, ...state.targets].map(key => {
				const child = state.childStates[key] ?? createDefaultParallelChildState(config, runtime);
				const value = encodeFieldState(config.childFieldTemplate, child, runtime) ?? '';
				return branchCodec.encode({ key, value }, context)!;
			});
			if (state.targets.length && state.alignBy != null) branches.push('a=' + state.alignBy);
			return branches;
		},
		decode(entries, context) {
			const { config, runtime } = context;
			if (!entries.length) return createDefaultParallelFieldState(config, runtime);
			const alignment = entries.at(-1)?.startsWith('a=') ? entries.pop()!.slice(2) : null;
			if (alignment != null && alignment !== config.defaultAlignBy && !findOption(config.alignByOptions ?? [], alignment)) {
				throw new Error(`Cannot restore parallel alignment '${alignment}' because it is not available in the current form.`);
			}
			const children = new Map<string, unknown>();
			for (const entry of entries) {
				const { key, value } = branchCodec.decode(entry, context);
				if (!config.fieldOptions.some(field => field.id === key))
					throw new Error(`Cannot restore parallel ${children.size ? 'field' : 'source'} '${key}' because it is not present in the current field options.`);
				if (children.has(key)) throw new Error(`Cannot restore duplicate parallel field '${key}'.`);
				children.set(key, value ? restoreFieldState(config.childFieldTemplate, value, runtime) : createDefaultParallelChildState(config, runtime));
			}
			const [source, ...targets] = children.keys();
			if (!source) throw new Error('Missing parallel source.');
			return { source, targets, alignBy: targets.length ? alignment : createDefaultParallelFieldState(config, runtime).alignBy, childStates: Object.fromEntries(children) };
		},
	});

export const parallelController = defineFieldController<'parallel', ParallelFieldDefinition>({
	kind: 'parallel',
	createDefaultState: createDefaultParallelFieldState,
	persistence: { key: () => 'parallel', codec: parallelPersistenceCodec },
	outputs: ['searchfield', 'patt'],
	collect(config, runtime, state, emit) {
		if (state.source) emit('searchfield', state.source);
		if (!state.source) return;
		const sourcePattern = getParallelChildPattern(config, runtime, state.childStates[state.source]);
		const targets = state.targets.map(fieldId => ({ fieldId, pattern: getParallelChildPattern(config, runtime, state.childStates[fieldId]) }));
		if (targets.length) {
			emit(
				'patt',
				parallelQuery(
					sourcePattern,
					targets.map(({ fieldId, pattern }) => parallelQueryTarget(fieldId, state.alignBy, pattern)),
				),
			);
		} else if (sourcePattern) emit('patt', sourcePattern);
	},
	summarize(config, runtime, state, emit) {
		if (state.source)
			emit({
				label: runtime.translate.$t(`search.parallel.searchSourceVersion`),
				value: parallelAnnotatedFieldLabel(config.fieldOptions.find(field => field.id === state.source) ?? { id: state.source }),
				summaryType: ['searchfield', 'patt'],
			});
		if (state.targets.length)
			emit({
				label: runtime.translate.$t(`search.parallel.andCompareWithTargetVersions`),
				value: state.targets.map(target => parallelAnnotatedFieldLabel(config.fieldOptions.find(field => field.id === target) ?? { id: target })).join(', '),
				summaryType: ['searchfield', 'patt'],
			});
		if (state.targets.length && state.alignBy) {
			const alignBy = findOption(config.alignByOptions ?? [], state.alignBy) ?? state.alignBy;
			emit({
				label: runtime.translate.$t(`search.parallel.alignBy`),
				value: optionLabel(alignBy),
				summaryType: ['searchfield', 'patt'],
			});
		}

		if (state.source) summarizeParallelChild(config, runtime, state.childStates[state.source], emit);
		for (const fieldId of state.targets) summarizeParallelChild(config, runtime, state.childStates[fieldId], emit);
	},
});
