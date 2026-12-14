import { toValue } from 'vue';

import {
	createDefaultTokenSequenceToken,
	createTokenSequenceFieldNode,
	resolveTokenSequenceFieldId,
	tokenSequenceLengthBounds,
	type TokenSequenceFieldConfig,
	type TokenSequenceFieldDefinition,
	type TokenSequenceFieldState,
} from '@/features/form/fields/token-sequence-field';
import { summary } from '@/features/form/model/form-summary';
import { annotationValueCodec } from '@/features/form/model/persistence/shared-field-codecs';
import {
	defineFieldController,
	encodeFieldState,
	gatherPattern,
	restoreFieldState,
	type FieldPersistenceContext,
	type FieldControllerProps,
	type FormRuntimeContext,
} from '@/features/form/model/types/form-controllers';

import { anyToken, sequence } from '@/shared/blacklab-query/nodes';
import { array, scalar } from '@/shared/persistence-codec';

/** Build a fresh token and child-state array for each default request. */
function createDefaultState(config: FieldControllerProps<TokenSequenceFieldConfig>, runtime: FormRuntimeContext): TokenSequenceFieldState {
	return Array.from({ length: tokenSequenceLengthBounds(config).defaultValue }, (_, index) => createDefaultTokenSequenceToken(config, runtime, index));
}

const tokenSequencePersistenceCodec = array(scalar<FieldPersistenceContext<TokenSequenceFieldConfig>>()).transform<TokenSequenceFieldState>({
	encode(state, context) {
		const { config, runtime } = context;
		return state.map(({ fieldId, fieldState }, index) => {
			const field = createTokenSequenceFieldNode(config, index, fieldId);
			const value = encodeFieldState(field, fieldState, runtime);
			// An unrestricted position still contributes one token to the sequence.
			return value == null ? '*' : annotationValueCodec.encode({ key: fieldId, value }, context)!;
		});
	},
	decode(tokens, context) {
		const { config, runtime } = context;
		const bounds = tokenSequenceLengthBounds(config);
		if (tokens.length < bounds.min || tokens.length > bounds.max) throw new Error(`Cannot restore token sequence length ${tokens.length}; expected ${bounds.min}-${bounds.max}.`);
		return tokens.map((token, index) => {
			if (token === '*') return createDefaultTokenSequenceToken(config, runtime, index);
			const { key: fieldId, value } = annotationValueCodec.decode(token, context);
			if (resolveTokenSequenceFieldId(config, fieldId) !== fieldId) throw new Error(`Cannot restore token ${index + 1} field '${fieldId}' because it is not available.`);
			const field = createTokenSequenceFieldNode(config, index, fieldId);
			return { fieldId, fieldState: restoreFieldState(field, value, runtime) };
		});
	},
});

export const tokenSequenceController = defineFieldController<'token-sequence', TokenSequenceFieldDefinition>({
	kind: 'token-sequence',
	createDefaultState,
	persistence: { key: config => config.persistKey, codec: tokenSequencePersistenceCodec },
	outputs: ['patt'],
	collect(config, runtime, state, emit) {
		const patterns = state.map((token, index) => {
			const field = createTokenSequenceFieldNode(config, index, token.fieldId);
			return gatherPattern(field, token.fieldState, runtime) ?? anyToken();
		});
		const pattern = sequence(patterns);
		if (pattern) emit('patt', pattern);
	},
	summarize(config, runtime, state, emit) {
		const length = summary(toValue(config.lengthDisplayName), state.length.toLocaleString(), undefined, config.groupId);
		if (length) emit(length);
		state.forEach((token, index) => {
			const field = createTokenSequenceFieldNode(config, index, token.fieldId);
			field.controller.summarize?.(field, runtime, token.fieldState, emit);
		});
	},
});
