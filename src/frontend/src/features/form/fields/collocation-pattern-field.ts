import type { CqlQueryBuilderOptions } from '@/features/cql-query-builder/model';
import type { QueryBuilderFieldState } from '@/features/form/fields/query-builder-field';
import type { FieldComponentProps, FieldDefinition } from '@/features/form/model/field-component-props';
import type { FormFieldNode } from '@/features/form/model/types/form-shape';

import type { Option } from '@/shared/options';

export type CollocationPatternMode = 'simple' | 'advanced' | 'expert';

export type CollocationSimplePatternState = {
	annotationId: string;
	fieldState: unknown;
};

export type CollocationPatternState = {
	mode: CollocationPatternMode;
	simple: CollocationSimplePatternState;
	advanced: QueryBuilderFieldState;
	expert: string;
};

export type CollocateState = {
	enabled: boolean;
	pattern: CollocationPatternState;
};

export type CollocationPatternOptions = {
	annotationOptions: Array<Option & { field: FormFieldNode }>;
	options: CqlQueryBuilderOptions;
	parsePattern: (cql: string) => Promise<QueryBuilderFieldState | null>;
};

export type CollocationPatternDefinition = FieldDefinition<CollocationPatternState, CollocationPatternOptions>;
export type CollocateDefinition = FieldDefinition<CollocateState, CollocationPatternOptions>;
export type CollocationPatternComponentProps = FieldComponentProps<CollocationPatternState> & CollocationPatternOptions;
export type CollocateComponentProps = FieldComponentProps<CollocateState> & CollocationPatternOptions;

export function simplePatternField(config: CollocationPatternOptions, annotationId: string): FormFieldNode {
	const option = config.annotationOptions.find(option => option.value === annotationId);
	if (!option) throw new Error(`Cannot restore collocation annotation '${annotationId}' because it is not available.`);
	return option.field;
}
