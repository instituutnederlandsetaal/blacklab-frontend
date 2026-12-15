import { isBLCollocationType, type BLCollocationScorer, type BLCollocationType } from '@/types/blacklabtypes';
import type { GroupDisplayMode } from '@/types/group-display-mode';

import { parseCollocationContext } from '@/shared/blacklab-query/collocation-context';
import { isCqlPatternNode, isLuceneNode, type CqlPatternNode, type LuceneNode } from '@/shared/blacklab-query/nodes';

type FormOutputValues = {
	searchfield: string;
	withspans: true;
	colltype: BLCollocationType;
	within: string;
	reltype: string;
	patt: CqlPatternNode;
	collpatt: CqlPatternNode;
	filter: LuceneNode;
	group: readonly string[] | null;
	sort: readonly string[] | null;
	/** A field can signal an invalid window explicitly, preventing the default from taking its place. */
	context: string | number | null;
	scorertype: BLCollocationScorer;
};

export type FormOutputName = keyof FormOutputValues;
export type Emit = <Name extends FormOutputName>(name: Name, value: FormOutputValues[Name]) => void;
export type FormOutputProducer = (emit: Emit) => void;

export type FormEmission<Names extends FormOutputName = FormOutputName> = {
	[Name in Names]: {
		readonly name: Name;
		readonly value: FormOutputValues[Name];
	};
}[Names];

const OUTPUT_VALIDATORS: Record<FormOutputName, (value: unknown) => boolean> = {
	patt: isCqlPatternNode,
	collpatt: isCqlPatternNode,
	filter: isLuceneNode,
	searchfield: value => typeof value === 'string',
	group: value => value === null || (Array.isArray(value) && value.every(item => typeof item === 'string')),
	sort: value => value === null || (Array.isArray(value) && value.every(item => typeof item === 'string')),
	withspans: value => value === true,
	colltype: isBLCollocationType,
	scorertype: value => typeof value === 'string',
	context: value => value === null || parseCollocationContext(value) !== null,
	within: value => typeof value === 'string',
	reltype: value => typeof value === 'string',
};

/** Validate an emission against the shared output vocabulary. */
export function isValidEmission(emission: { name: unknown; value: unknown }): emission is FormEmission {
	return typeof emission.name === 'string' && isFormOutputName(emission.name) && OUTPUT_VALIDATORS[emission.name](emission.value);
}

export type FormIssue = {
	severity: 'warning' | 'error';
	/** A translation key blocks submission with an alert. Use true for inline field errors. */
	blocking?: string | true;
	message: string;
};

export type ResultPreset = GroupDisplayMode | null;

export type SummaryType = FormOutputName;
type SummaryValue = {
	label: string;
	value: string;
	group?: string;
};
export type SummaryInput = SummaryValue & { summaryType?: readonly SummaryType[] };
export type SummaryEntry = SummaryValue & { summaryType: readonly SummaryType[] };

/** Narrow names from untyped extension producers to the shared output vocabulary. */
export function isFormOutputName(value: string): value is FormOutputName {
	return Object.hasOwn(OUTPUT_VALIDATORS, value);
}
