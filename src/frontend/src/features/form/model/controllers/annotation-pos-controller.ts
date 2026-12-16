import { toValue } from 'vue';

import { findTagsetValue, getVisibleSubAnnotationValues, type AnnotationPosFieldDefinition, type AnnotationPosFieldState } from '@/features/form/fields/annotation-pos-field';
import { defineFieldController } from '@/features/form/model/types/form-controllers';

import { checkSelection } from './validation';

import { compileCql } from '@/shared/blacklab-query/compile';
import { annotation, booleanNode, type CqlPatternNode } from '@/shared/blacklab-query/nodes';
import { array, record, scalar } from '@/shared/persistence-codec';

const persistenceCodec = record(array(scalar()).default([]))
	.default({})
	.omitWhen(state => Object.values(state).every(values => !values.length));

function statePattern(state: AnnotationPosFieldState) {
	return booleanNode(
		'and',
		Object.entries(state)
			.filter(([, values]) => values.length)
			.map(([annotationId, values]) => annotation(annotationId, 'literal', values)!),
	) as CqlPatternNode | null;
}

export const annotationPosController = defineFieldController<'annotation-pos', AnnotationPosFieldDefinition>({
	kind: 'annotation-pos',
	createDefaultState: () => ({}),
	persistence: { key: config => config.annotationId, codec: persistenceCodec },
	outputs: ['patt'],
	collect(config, runtime, state, emit) {
		const { annotationId, tagset } = config;
		const [pos] = state[annotationId] ?? [];
		const selected = findTagsetValue(tagset, pos);
		for (const [id, values] of Object.entries(state)) {
			if (id === annotationId) checkSelection([...Object.keys(tagset.values), ...Object.values(tagset.values)], values, runtime);
			else checkSelection(selected?.subAnnotationIds.includes(id) ? getVisibleSubAnnotationValues(tagset, pos, id) : [], values, runtime);
		}
		const pattern = statePattern(state);
		if (pattern) emit('patt', pattern);
		if (pos) return { label: toValue(config.displayName) ?? annotationId, value: (pattern && compileCql(pattern)) || pos, group: config.groupId };
	},
});
