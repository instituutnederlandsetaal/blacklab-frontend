import type { AnyFieldDefinition, FieldNodeProps, FieldState } from '@/features/form/model/field-component-props';
import type { Emit, FormOutputName, ResultPreset, SummaryInput } from '@/features/form/model/types/form-output';
import type { BaseFieldNode, FormFieldNode } from '@/features/form/model/types/form-shape';

import type { CompiledOutputs } from './blacklab-params';

import { combineCqlPatterns } from '@/shared/blacklab-query/compile';
import { isCqlPatternNode, type CqlPatternNode } from '@/shared/blacklab-query/nodes';
import type { Translate } from '@/shared/i18n/types';
import type { CodecFunctions } from '@/shared/persistence-codec';

type FormRuntimeCorpus = {
	readonly indexId?: string;
	readonly isParallelCorpus?: boolean;
	readonly textDirection?: 'ltr' | 'rtl';
};

export type FormRuntimeContext = {
	readonly corpus: FormRuntimeCorpus;
	readonly translate: Translate;
};

export type FieldControllerProps<Extra> = BaseFieldNode & Extra;
export type EncodedFieldValue = string | string[];

export type FieldPersistenceContext<Extra> = {
	readonly config: FieldControllerProps<Extra>;
	readonly runtime: FormRuntimeContext;
};

type FieldPersistence<State, Extra> = {
	/** Short stable key used under the scoped f.* URL namespace. Must be unique within the active form. */
	key: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext) => string;
	/** The codec payload recoverable from a submitted query, without an f.* parameter. */
	fromQuery?: (query: Readonly<CompiledOutputs>) => string | undefined;
	codec: CodecFunctions<State, FieldPersistenceContext<Extra>>;
};

export type FieldController<Kind extends string = string, State = any, Extra = object> = {
	/** Unique key for this controller. */
	kind: Kind;
	createDefaultState: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext) => State;
	collect: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext, state: State, sink: Emit) => void;
	summarize?: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext, state: State, emit: (summary: SummaryInput) => void) => void;
	getResultPreset?: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext, state: State) => ResultPreset | undefined;
	persistence: FieldPersistence<State, Extra>;
	/** Semantic outputs this field may emit. */
	outputs: readonly FormOutputName[];
};

export type AnyFieldController = FieldController<string, any, any>;

/** An embedded query field may emit only pattern nodes. */
export function gatherPattern(field: FormFieldNode, state: unknown, runtime: FormRuntimeContext): CqlPatternNode | null {
	const patterns: CqlPatternNode[] = [];
	field.controller.collect(field, runtime, state, (output, value) => {
		if (output !== 'patt') throw new Error(`Unexpected '${String(output)}' output from embedded field '${field.id}'.`);
		if (!isCqlPatternNode(value)) throw new Error(`Malformed 'patt' output from embedded field '${field.id}'.`);
		patterns.push(value);
	});
	return combineCqlPatterns(patterns);
}

/** Controller config derived from a field contract, plus controller-only node props. */
export type FieldControllerConfig<Definition extends AnyFieldDefinition, Extra extends object = object> = FieldNodeProps<Definition> & Extra;

/** A controller whose state and field props come from one field contract. */
export type FieldControllerFor<Kind extends string, Definition extends AnyFieldDefinition, Extra extends object = object> = FieldController<
	Kind,
	FieldState<Definition>,
	FieldControllerConfig<Definition, Extra>
>;

/** Define a controller against a field contract instead of repeating its state and node props. */
export function defineFieldController<Kind extends string, Definition extends AnyFieldDefinition, Extra extends object = object>(
	definition: FieldControllerFor<Kind, Definition, Extra>,
): FieldControllerFor<Kind, Definition, Extra> {
	return definition;
}

/** Resolve a field's persistence key with the field itself as controller configuration. */
export function getFieldPersistKey(field: { controller: AnyFieldController } & BaseFieldNode, runtime: FormRuntimeContext): string {
	return field.controller.persistence.key(field, runtime);
}

export function encodeFieldState(field: { controller: AnyFieldController } & BaseFieldNode, state: unknown, runtime: FormRuntimeContext): string | null {
	return field.controller.persistence.codec.encode(state, { config: field, runtime });
}

/** Restore nested field state with the field itself as controller configuration. */
export function restoreFieldState(field: { controller: AnyFieldController } & BaseFieldNode, payload: EncodedFieldValue, runtime: FormRuntimeContext): unknown {
	if (Array.isArray(payload)) throw new Error(`Cannot restore field persistence from multiple URL values.`);
	return field.controller.persistence.codec.decode(payload, { config: field, runtime });
}
