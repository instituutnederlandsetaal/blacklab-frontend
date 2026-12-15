import type { FieldComponentProps, FieldDefinition } from '@/features/form/model/field-component-props';

import type { Options } from '@/shared/options';

export type CollocationGroupingState = { annotation: string; sensitive: boolean };
export type CollocationGroupingOptions = { options: Options; defaultAnnotation: string };
export type CollocationGroupingDefinition = FieldDefinition<CollocationGroupingState, CollocationGroupingOptions>;
export type CollocationGroupingComponentProps = FieldComponentProps<CollocationGroupingState> & CollocationGroupingOptions;
