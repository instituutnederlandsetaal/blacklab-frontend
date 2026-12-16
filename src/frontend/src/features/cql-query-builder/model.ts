import type { NormalizedAnnotation } from '@/types/apptypes';

import { type BooleanOp, type Condition, type Result as CqlParseResult } from '@/shared/blacklab-query/bcql-json-interpreter';
import { annotation, anyToken, booleanNode, repeat, sequence, xmlTag, type CqlAnnotationNode } from '@/shared/blacklab-query/nodes';
import type { Options } from '@/shared/options';
import useUid from '@/shared/utils/uid';

// Updated types for the Vue implementation of CQL Query Builder

type CqlAnnotationValueComparator = '=' | '!=' | 'startsWith' | 'endsWith';
export type CqlAnnotationCombinator = '&' | '|';

interface CqlTokenProperties {
	optional: boolean;
	minRepeats: number;
	/** Null means the maximum is unbounded. */
	maxRepeats: number | null;
	beginOfSentence: boolean;
	endOfSentence: boolean;
}

export interface CqlAttributeData {
	id: string;
	annotationId: string;
	comparator: CqlAnnotationValueComparator;
	values: string[];
	caseSensitive: boolean;
	uploadedValue?: string;
}

// Union type for mixed array entries
export type CqlGroupEntry = CqlAttributeData | CqlAttributeGroupData;

export interface CqlAttributeGroupData {
	id: string;
	operator: CqlAnnotationCombinator;
	entries: CqlGroupEntry[];
}

// Helper functions to distinguish between entry types
export function isCqlAttributeData(entry: CqlGroupEntry): entry is CqlAttributeData {
	return 'annotationId' in entry;
}

export interface CqlTokenData {
	id: string;
	properties: CqlTokenProperties;
	rootAttributeGroup: CqlAttributeGroupData;
}

export interface CqlQueryBuilderData {
	tokens: CqlTokenData[];
}

function createDefaultCqlAttribute(defaultAnnotationId: string): CqlAttributeData {
	return {
		id: `attr_${useUid()}`,
		annotationId: defaultAnnotationId,
		comparator: '=',
		values: [''],
		caseSensitive: false,
	};
}

function createDefaultCqlAttributeGroup(defaultAnnotationId: string): CqlAttributeGroupData {
	return {
		id: `group_${useUid()}`,
		operator: '&',
		entries: [createDefaultCqlAttribute(defaultAnnotationId)],
	};
}

export function createDefaultCqlToken(defaultAnnotationId: string): CqlTokenData {
	return {
		id: `token_${useUid()}`,
		properties: {
			optional: false,
			minRepeats: 1,
			maxRepeats: 1,
			beginOfSentence: false,
			endOfSentence: false,
		},
		rootAttributeGroup: createDefaultCqlAttributeGroup(defaultAnnotationId),
	};
}

export function createDefaultCqlQueryBuilderData(defaultAnnotationId: string): CqlQueryBuilderData {
	return {
		tokens: [createDefaultCqlToken(defaultAnnotationId)],
	};
}

// Options type for CQL Query Builder - contains all that is needed for it to do its thing
export interface CqlQueryBuilderOptions {
	indexId: string;
	// Store-derived values (language-agnostic)
	defaultAnnotationId: string;
	// searchAnnotationIds: string[];
	textDirection: 'ltr' | 'rtl';
	allAnnotationsMap: Record<string, NormalizedAnnotation>;
	autocomplete: (annot: NormalizedAnnotation, query: string) => Promise<string[]>;

	// Precomputed options (language-agnostic)
	annotationOptions: Options;
}

function splitAlternatives(value: string): string[] {
	const parts: string[] = [];
	let start = 0;
	let depth = 0;
	let inClass = false;
	for (let i = 0; i < value.length; i++) {
		const char = value[i];
		if (char === '\\') i++;
		else if (char === '[') inClass = true;
		else if (char === ']') inClass = false;
		else if (!inClass && char === '(') depth++;
		else if (!inClass && char === ')') depth--;
		else if (!inClass && depth === 0 && char === '|') {
			parts.push(value.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(value.slice(start));
	return parts;
}

function attributeRegex({ values, comparator }: CqlAttributeData): string {
	return values
		.filter(value => value !== '')
		.map(value => {
			if (comparator !== 'startsWith' && comparator !== 'endsWith') return value;
			const grouped = splitAlternatives(value).length > 1 ? `(${value})` : value;
			return comparator === 'startsWith' ? `${grouped}.*` : `.*${grouped}`;
		})
		.join('|');
}

function attributeToPredicate(attribute: CqlAttributeData): CqlAnnotationNode | null {
	const value = attributeRegex(attribute);
	if (!value) return null;
	return annotation(attribute.annotationId, 'regex', value, {
		operator: attribute.comparator === '!=' ? '!=' : '=',
		caseSensitive: attribute.caseSensitive || undefined,
	});
}

function groupToPredicate(group: CqlAttributeGroupData): CqlAnnotationNode | null {
	const children = group.entries.map(entry => (isCqlAttributeData(entry) ? attributeToPredicate(entry) : groupToPredicate(entry))).filter(child => child != null);
	return booleanNode(group.operator === '|' ? 'or' : 'and', children);
}

export function tokenToPatternParts(token: CqlTokenData) {
	const predicate = groupToPredicate(token.rootAttributeGroup);
	const { beginOfSentence, endOfSentence, minRepeats, maxRepeats, optional } = token.properties;
	const hasRepeat = optional || minRepeats !== 1 || maxRepeats !== 1;
	if (!predicate && !hasRepeat && !beginOfSentence && !endOfSentence) return [];

	const body = predicate ?? anyToken();
	const repeated = hasRepeat ? repeat({ child: body, minRepeats, maxRepeats, optional }) : body;
	return [beginOfSentence ? xmlTag('s') : null, repeated, endOfSentence ? xmlTag('s', true) : null];
}

/** Convert the editor draft to a CQL sequence, omitting untouched token placeholders. */
export function queryBuilderStateToPattern(state: CqlQueryBuilderData) {
	return sequence(state.tokens.flatMap(tokenToPatternParts));
}

export function getQueryBuilderStateFromParsedQuery(queries: CqlParseResult[]): {
	query: CqlQueryBuilderData;
	targetQueries: CqlQueryBuilderData[];
} {
	// Find source query (no targetVersion) and target queries (with targetVersion)
	const sourceQuery = queries.find(q => !q.targetVersion);
	const targetQueries = queries.filter(q => !!q.targetVersion);

	const parseQuery = (parsedQuery: CqlParseResult): CqlQueryBuilderData => {
		let nextId = 0;
		const generateId = () => `generated_${nextId++}`;

		const tokens = parsedQuery.targetVersion && parsedQuery.query === '_' ? [] : parsedQuery.tokens || [];
		const parsedTokens = tokens.map(token => {
			// Display the standalone ? quantifier using the Optional checkbox.
			const optional = token.repeats?.min === 0 && token.repeats.max === 1;
			const { min, max } = optional || !token.repeats ? { min: 1, max: 1 } : token.repeats;
			const tokenData: CqlTokenData = {
				id: generateId(),
				properties: {
					optional: optional || token.optional,
					minRepeats: min,
					maxRepeats: max,
					beginOfSentence: !!token.leadingXmlTag && token.leadingXmlTag.name === 's',
					endOfSentence: !!token.trailingXmlTag && token.trailingXmlTag.name === 's',
				},
				rootAttributeGroup: {
					id: generateId(),
					operator: '&', // default operator
					entries: [],
				},
			};

			// Parse the token expression into the root attribute group
			if (token.expression) {
				const expr = parseExpression(token.expression, generateId);
				if ('entries' in expr) {
					tokenData.rootAttributeGroup = expr;
				} else {
					// If the expression is a single attribute, wrap it in a group for consistency
					tokenData.rootAttributeGroup.entries.push(expr);
				}
			}

			return tokenData;
		});

		return {
			tokens: parsedTokens,
		};
	};

	// Parse expression tree into CQL entries
	const parseExpression = (expression: BooleanOp | Condition, generateId: () => string): CqlAttributeGroupData | CqlAttributeData => {
		if (expression.type === 'booleanOp') {
			const operator = expression.operator;

			const firstGroupWithOperator = new Map<string, CqlAttributeGroupData>();
			const ourEntries = [] as CqlGroupEntry[];
			for (const entry of expression.clauses.map(c => parseExpression(c, generateId))) {
				if (!('entries' in entry)) {
					ourEntries.push(entry);
					continue;
				}
				const subgroup = entry;
				if (subgroup.operator === operator) {
					ourEntries.push(...subgroup.entries);
				} else if (!firstGroupWithOperator.has(subgroup.operator)) {
					firstGroupWithOperator.set(subgroup.operator, subgroup);
				} else {
					firstGroupWithOperator.get(subgroup.operator)!.entries.push(...subgroup.entries);
				}
			}
			ourEntries.push(...firstGroupWithOperator.values());
			return {
				id: generateId(),
				operator,
				entries: ourEntries,
			};
		} else {
			// (expression.type === 'condition')
			// Parse attribute value for case sensitivity and special operators
			let value = expression.value;
			let caseSensitive = false;
			let operator = expression.operator;

			// Check for case sensitivity flags
			if (value.indexOf('(?-i)') === 0) {
				caseSensitive = true;
				value = value.substring(5);
			} else if (value.indexOf('(?c)') === 0) {
				caseSensitive = true;
				value = value.substring(4);
			}

			// Only use a comparator when every alternative has the same wildcard.
			let comparator: CqlAnnotationValueComparator = '=';
			let values = splitAlternatives(value);
			const hasEmptyAlternative = values.some(part => part === '');
			if (hasEmptyAlternative) values = [value];
			if (operator === '=' && !hasEmptyAlternative && values.every(part => part.length > 2 && part.startsWith('.*'))) {
				comparator = 'endsWith';
				values = values.map(part => part.slice(2));
			} else if (operator === '=' && !hasEmptyAlternative && values.every(part => part.length > 2 && /(^|[^\\])(\\\\)*\.\*$/.test(part))) {
				comparator = 'startsWith';
				values = values.map(part => part.slice(0, -2));
			} else {
				comparator = operator;
			}

			const attributeData: CqlAttributeData = {
				id: generateId(),
				annotationId: expression.name,
				comparator,
				values,
				caseSensitive,
			};

			return attributeData;
		}
	};

	// Parse source query or create empty state
	const query = sourceQuery
		? parseQuery(sourceQuery)
		: {
				tokens: [],
			};

	// Parse target queries
	const parsedTargetQueries = targetQueries.map(parseQuery);

	return {
		query,
		targetQueries: parsedTargetQueries,
	};
}
