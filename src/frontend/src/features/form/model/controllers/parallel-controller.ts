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
	FieldError,
	encodeFieldState,
	gatherPattern,
	restoreFieldState,
	type FieldPersistenceContext,
	type FieldControllerProps,
	type FormRuntimeContext,
} from '@/features/form/model/types/form-controllers';
import type { SummaryInput } from '@/features/form/model/types/form-output';

import { checkSelection } from './validation';

import { parallelQuery, parallelQueryTarget } from '@/shared/blacklab-query/nodes';
import { findOption, optionLabel } from '@/shared/options';
import { array, keyed, scalar } from '@/shared/persistence-codec';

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
			const branches = [state.source, ...state.targets].map(key => {
				// An empty source slot keeps targets in their own positions.
				if (key === null) return ':';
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
			const missingSource = entries[0] === ':';
			if (missingSource) entries.shift();
			const children = new Map<string, unknown>();
			for (const entry of entries) {
				const { key, value } = branchCodec.decode(entry, context);
				if (children.has(key)) throw new Error(`Cannot restore duplicate parallel field '${key}'.`);
				children.set(key, value ? restoreFieldState(config.childFieldTemplate, value, runtime) : createDefaultParallelChildState(config, runtime));
			}
			const targets = [...children.keys()];
			const source = missingSource ? null : (targets.shift() ?? null);
			return { source, targets, alignBy: targets.length ? alignment : createDefaultParallelFieldState(config, runtime).alignBy, childStates: Object.fromEntries(children) };
		},
	});

export const parallelController = defineFieldController<'parallel', ParallelFieldDefinition>({
	kind: 'parallel',
	createDefaultState: createDefaultParallelFieldState,
	persistence: { key: () => 'parallel', codec: parallelPersistenceCodec },
	outputs: ['searchfield', 'patt'],
	collect(config, runtime, state, emit) {
		if (!state.source) throw new FieldError(runtime.translate.$t('search.parallel.errorNoSourceVersion'));
		const branches = [state.source, ...state.targets];
		checkSelection(
			config.fieldOptions.map(field => field.id),
			branches,
			runtime,
		);
		if (state.targets.length && state.alignBy && state.alignBy !== config.defaultAlignBy) checkSelection(config.alignByOptions ?? [], state.alignBy, runtime);
		const label = (id: string) => parallelAnnotatedFieldLabel(config.fieldOptions.find(field => field.id === id) ?? { id });
		const summaries: SummaryInput[] = [{ label: runtime.translate.$t('search.parallel.searchSourceVersion'), value: label(state.source) }];
		if (state.targets.length) {
			summaries.push({ label: runtime.translate.$t('search.parallel.andCompareWithTargetVersions'), value: state.targets.map(label).join(', ') });
			if (state.alignBy) {
				const alignBy = findOption(config.alignByOptions ?? [], state.alignBy) ?? state.alignBy;
				summaries.push({ label: runtime.translate.$t('search.parallel.alignBy'), value: optionLabel(alignBy) });
			}
		}

		const [source, ...targets] = branches.map(id => ({
			id,
			pattern: gatherPattern(config.childFieldTemplate, state.childStates[id] ?? createDefaultParallelChildState(config, runtime), runtime, summaries),
		}));
		emit('searchfield', source.id);
		if (targets.length)
			emit(
				'patt',
				parallelQuery(
					source.pattern,
					targets.map(({ id, pattern }) => parallelQueryTarget(id, state.alignBy, pattern)),
				),
			);
		else if (source.pattern) emit('patt', source.pattern);
		return summaries;
	},
});
