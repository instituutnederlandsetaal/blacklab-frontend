import { queryBuilderStateToPattern } from '@/features/cql-query-builder/model';
import type {
	CollocateDefinition,
	CollocationPatternDefinition,
	CollocationPatternOptions,
	CollocationPatternState,
	CollocationSimplePatternState,
} from '@/features/form/fields/collocation-pattern-field';
import { simplePatternField } from '@/features/form/fields/collocation-pattern-field';
import { queryBuilderPersistenceCodec } from '@/features/form/model/controllers/query-builder-controller';
import { expertQueryPersistenceCodec, expertQueryToPattern } from '@/features/form/model/controllers/raw-cql-query-controller';
import { fieldObject } from '@/features/form/model/persistence/field-codecs';
import { defineFieldController, encodeFieldState, gatherPattern, restoreFieldState, type FormRuntimeContext } from '@/features/form/model/types/form-controllers';

import { compileCql } from '@/shared/blacklab-query/compile';
import { bool, scalar } from '@/shared/persistence-codec';

function collocationPatternToNode(config: CollocationPatternOptions, runtime: FormRuntimeContext, state: CollocationPatternState) {
	if (state.mode === 'expert') return expertQueryToPattern(state.expert);
	if (state.mode === 'advanced') return queryBuilderStateToPattern(state.advanced);
	return gatherPattern(simplePatternField(config, state.simple.annotationId), state.simple.fieldState, runtime);
}

export function collocationPatternToCql(config: CollocationPatternOptions, runtime: FormRuntimeContext, state: CollocationPatternState): string {
	const pattern = collocationPatternToNode(config, runtime, state);
	return pattern ? (compileCql(pattern) ?? '') : '';
}

const object = fieldObject<CollocationPatternOptions>();
const simple = object({
	annotationId: scalar().atRoot(),
	encodedState: scalar().default('').at('s'),
})
	.default(({ config }) => ({ annotationId: config.options.defaultAnnotationId, encodedState: '' }))
	.transform<CollocationSimplePatternState>({
		encode({ annotationId, fieldState }, { config, runtime }) {
			const field = simplePatternField(config, annotationId);
			return { annotationId, encodedState: encodeFieldState(field, fieldState, runtime) ?? '' };
		},
		decode({ annotationId, encodedState }, { config, runtime }) {
			const field = simplePatternField(config, annotationId);
			return { annotationId, fieldState: encodedState ? restoreFieldState(field, encodedState, runtime) : field.controller.createDefaultState(field, runtime) };
		},
	});

const patternCodec = object({
	mode: scalar().mapped({ simple: 's', advanced: 'a', expert: 'e' }).default('simple').at('m'),
	simple: simple.at('s'),
	advanced: queryBuilderPersistenceCodec.at('a'),
	expert: expertQueryPersistenceCodec.at('e'),
});

const pattern = patternCodec.default(context => patternCodec.decode('', context)).omitWhen((state, context) => patternCodec.encode(state, context) === '');

export const keywordController = defineFieldController<'collocation-keyword', CollocationPatternDefinition>({
	kind: 'collocation-keyword',
	createDefaultState: (config, runtime) => pattern.decode(null, { config, runtime }),
	persistence: { key: () => 'coll:keyword', codec: pattern },
	outputs: ['patt'],
	collect(config, runtime, state, emit) {
		const patt = collocationPatternToNode(config, runtime, state);
		if (patt) emit('patt', patt);
	},
	summarize(config, runtime, state, emit) {
		const value = collocationPatternToCql(config, runtime, state);
		if (value) emit({ label: runtime.translate.$t('collocations.keywordPattern'), value });
	},
});

export const collocateController = defineFieldController<'collocate', CollocateDefinition>({
	kind: 'collocate',
	createDefaultState: (config, runtime) => ({ enabled: false, pattern: pattern.decode(null, { config, runtime }) }),
	persistence: { key: () => 'coll:collocate', codec: object({ enabled: bool().default(false).at('on'), pattern: pattern.at('p') }) },
	outputs: ['collpatt'],
	collect(config, runtime, state, emit) {
		if (!state.enabled) return;
		const patt = collocationPatternToNode(config, runtime, state.pattern);
		if (patt) emit('collpatt', patt);
	},
	summarize(config, runtime, state, emit) {
		const cql = state.enabled ? collocationPatternToCql(config, runtime, state.pattern) : '';
		emit({
			label: runtime.translate.$t(cql ? 'collocations.collocatePattern' : 'collocations.collocates'),
			value: cql || runtime.translate.$t('collocations.anyCollocate'),
		});
	},
});
