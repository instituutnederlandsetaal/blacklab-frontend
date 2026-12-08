import type { SummaryInput, SummaryType } from './types/form-output';

import { valuesToArray, type QueryValues } from '@/shared/blacklab-query/nodes';
import { filterOptions, isOptGroup, optionLabel, type Options } from '@/shared/utils/options';

type RangeInput = { low?: string | null; high?: string | null };

const re_whitespace = /\s/;
const summarize = (values: QueryValues, options?: Options): string | null => {
	values = valuesToArray(values);
	if (options) {
		const { matched, unknown } = filterOptions(options, values);
		values = [...matched, ...unknown].flatMap(option => (isOptGroup(option) ? option.options : option)).map(optionLabel);
	}
	if (values.length > 1) return values.map(value => `"${value}"`).join(', ');
	if (values.length === 1) return values[0].match(re_whitespace) ? `"${values[0]}"` : values[0];
	return null;
};
const summarizeRange = (low?: string | null, high?: string | null): string | null => {
	if (low && high) return `${low} - ${high}`;
	if (low) return `≥ ${low}`;
	if (high) return `≤ ${high}`;
	return null;
};
export const summary = (label: string, values: QueryValues | RangeInput, summaryType?: readonly SummaryType[], group?: string, options?: Options): SummaryInput | null => {
	const { low, high } = values as RangeInput;
	const value = typeof low === 'string' || typeof high === 'string' ? summarizeRange(low, high) : summarize(values as QueryValues, options);
	return value ? { label, value, summaryType, group } : null;
};
