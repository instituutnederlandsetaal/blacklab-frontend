import type { RangeMode, RangeModeOption } from '@/features/form/fields/generic/range-mode';
import type { NamedFieldComponentProps, NamedFieldDefinition } from '@/features/form/model/field-component-props';

export type RangeFieldState = {
	low: string;
	high: string;
	mode: RangeMode;
};
type RangeFieldExtraProps = {
	lowPlaceholder?: string;
	highPlaceholder?: string;
	inputType?: 'text' | 'number';
	/** Deferred labels and descriptions for the strict/permissive selector. */
	modeOptions?: RangeModeOption[];
	/** Lock the range mode to a fixed value if present. */
	mode?: RangeMode | null;
	/** Show the strict/permissive range mode selector. Enabled automatically for multi-field ranges. */
	showMode?: boolean;
	lowField?: string;
	highField?: string;
};
export type RangeFieldDefinition = NamedFieldDefinition<RangeFieldState, RangeFieldExtraProps, 'lowPlaceholder' | 'highPlaceholder'>;

export function rangeInputType(config: Pick<RangeFieldExtraProps, 'inputType' | 'lowField' | 'highField' | 'showMode'>) {
	return config.inputType ?? (config.showMode || (config.lowField && config.highField) ? 'number' : 'text');
}

export const createDefaultRangeFieldState = (): RangeFieldState => ({
	low: '',
	high: '',
	mode: 'strict',
});

/** Materialized for Vue's runtime prop extraction; equivalent to `RangeFieldDefinition['componentProps']`. */
export type RangeFieldComponentProps = NamedFieldComponentProps<RangeFieldState> & RangeFieldExtraProps;
