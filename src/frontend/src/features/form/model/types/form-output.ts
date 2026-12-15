import { isBLCollocationType, type BLCollocationScorer, type BLCollocationType } from '@/types/blacklabtypes';
import type { GroupDisplayMode } from '@/types/group-display-mode';

import { isCqlPatternNode, isLuceneNode, type CqlPatternNode, type LuceneNode } from '@/shared/blacklab-query/nodes';

/** An explicit null prevents an invalid window from falling back to the target default. */
type CollocationContext = null | number | readonly [number, number];

function isSafeNonNegativeInteger(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isCollocationContext(value: unknown): value is CollocationContext {
	return value === null || isSafeNonNegativeInteger(value) || (Array.isArray(value) && value.length === 2 && value.every(isSafeNonNegativeInteger));
}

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
	context: CollocationContext;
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
	context: isCollocationContext,
	within: value => typeof value === 'string',
	reltype: value => typeof value === 'string',
};

/** Validate an emission against the shared output vocabulary. */
export function isValidEmission(emission: { name: unknown; value: unknown }): emission is FormEmission {
	return typeof emission.name === 'string' && isFormOutputName(emission.name) && OUTPUT_VALIDATORS[emission.name](emission.value);
}

export type FormIssue = {
	severity: 'warning' | 'error';
	/** Only blocking issues prevent the compiled query from replacing the current search. */
	blocking?: boolean;
	/** Localized feedback for errors not already explained by a field. */
	messageKey?: string;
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
