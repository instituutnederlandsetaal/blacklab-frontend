import type { FieldComponentProps, FieldDefinition } from '@/features/form/model/field-component-props';
import type { FormFieldNode } from '@/features/form/model/types/form-shape';

import type { Option } from '@/shared/options';

export type CollocationPatternMode = 'simple' | 'extended' | 'expert';

export type CollocationPatternState = {
	mode: CollocationPatternMode;
	simple: { annotationId: string; fieldState: unknown };
	extended: Record<string, unknown>;
	extendedGroup?: string;
	expert: string;
};

export type CollocationPatternOptions = {
	defaultAnnotationId: string;
	annotationOptions: Array<Option & { field: FormFieldNode }>;
	/** Embedded fields use their annotation ID as the key in the Extended draft. */
	extendedGroups: Array<Option & { fields: FormFieldNode[] }>;
};

export type CollocationPatternDefinition = FieldDefinition<CollocationPatternState, CollocationPatternOptions>;
export type CollocationPatternComponentProps = FieldComponentProps<CollocationPatternState> & CollocationPatternOptions;

export function simplePatternField(config: CollocationPatternOptions, annotationId: string): FormFieldNode {
	const option = config.annotationOptions.find(option => option.value === annotationId);
	if (!option) throw new Error(`Cannot restore collocation annotation '${annotationId}' because it is not available.`);
	return option.field;
}
