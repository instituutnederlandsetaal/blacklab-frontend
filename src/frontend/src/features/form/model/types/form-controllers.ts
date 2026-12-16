import type { AnyFieldDefinition, FieldNodeProps, FieldState } from '@/features/form/model/field-component-props';
import type { Emit, FormOutputName, ResultPreset, SummaryEntry, SummaryInput } from '@/features/form/model/types/form-output';
import type { BaseFieldNode, FormFieldNode } from '@/features/form/model/types/form-shape';

import type { CompiledParams } from './blacklab-params';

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

export type FieldPersistenceContext<Extra> = {
	readonly config: FieldControllerProps<Extra>;
	readonly runtime: FormRuntimeContext;
};

type FieldPersistence<State, Extra> = {
	/** Short stable key used under the scoped f.* URL namespace. Must be unique within the active form. */
	key: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext) => string;
	codec: CodecFunctions<State, FieldPersistenceContext<Extra>>;
	/**
	 * Derive a codec payload from the submitted BlackLab parameters, or return undefined to keep the field default.
	 * Restoration uses this payload when the f.* key is absent. Submission omits the key when codec.encode returns the same string.
	 */
	encodedValueFromQuery?: (query: Readonly<CompiledParams>, config: FieldControllerProps<Extra>) => string | undefined;
};

/** A user-correctable error. Embedded controllers propagate it to the containing field. */
export class FieldError extends Error {
	constructor(
		message: string,
		readonly severity: 'error' | 'warning' = 'error',
	) {
		super(message);
	}
}

export type FieldController<Kind extends string = string, State = any, Extra = object> = {
	/** Unique key for this controller. */
	kind: Kind;
	createDefaultState: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext) => State;
	/** Emit query outputs and return their summaries. Throw a FieldError to report invalid input. */
	collect: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext, state: State, emit: Emit) => SummaryInput | SummaryInput[] | null | void;
	getResultPreset?: (config: FieldControllerProps<Extra>, runtime: FormRuntimeContext, state: State) => ResultPreset | undefined;
	persistence: FieldPersistence<State, Extra>;
	/** Semantic outputs this field may emit. */
	outputs: readonly FormOutputName[];
};

export type AnyFieldController = FieldController<string, any, any>;

export function collectFieldOutputs(field: FormFieldNode, state: unknown, runtime: FormRuntimeContext, emit: Emit): SummaryEntry[] {
	const result = field.controller.collect(field, runtime, state, emit);
	if (!result) return [];
	return (Array.isArray(result) ? result : [result]).map(entry => ({ ...entry, summaryType: entry.summaryType ?? field.controller.outputs }));
}

/** An embedded query field may emit only pattern nodes. */
export function gatherPattern(field: FormFieldNode, state: unknown, runtime: FormRuntimeContext, summaries?: SummaryInput[]): CqlPatternNode | null {
	const patterns: CqlPatternNode[] = [];
	const entries = collectFieldOutputs(field, state, runtime, (output, value) => {
		if (output !== 'patt') throw new Error(`Unexpected '${String(output)}' output from embedded field '${field.id}'.`);
		if (!isCqlPatternNode(value)) throw new Error(`Malformed 'patt' output from embedded field '${field.id}'.`);
		patterns.push(value);
	});
	summaries?.push(...entries);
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

export function restoreFieldState(field: { controller: AnyFieldController } & BaseFieldNode, payload: string, runtime: FormRuntimeContext): unknown {
	return field.controller.persistence.codec.decode(payload, { config: field, runtime });
}
