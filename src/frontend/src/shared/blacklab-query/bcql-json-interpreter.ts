/** BCQL JSON INTERPRETER:
 *
 * Takes the JSON tree structure returned by BlackLab's /parse-pattern endpoint and
 * interprets it for use in the frontend.
 *
 * This means we don't have to implement a full parser for the BCQL language in the
 * frontend as well, but just rely on BlackLab's parser.
 *
 * Obviously, that means the JSON tree structure returned by BlackLab's parser must
 * be stable. The documentation can be found here:
 * https://blacklab.ivdnt.org/server/rest-api/search/parse-pattern.html#json-query-structure
 */

import type { BLParsePatternResponse } from '@/types/blacklabtypes';

import type {
	BCQLAndNode,
	BCQLCompareNode,
	BCQLOrNode,
	BCQLPositionFilterNode,
	BCQLQueryNode,
	BCQLRegexNode,
	BCQLRelationTargetNode,
	BCQLRepeatNode,
	BCQLTagAttributeExpressionNode,
	BCQLTagsNode,
	BCQLTextPatternNode,
	BCQLTextPatternStruct,
} from './bcql-json-ast';

type XmlTag = {
	type: 'xml';
	/** xml token name excluding namespace, brackets, attributes etc */
	name: string;
	isClosingTag: boolean;
};

export type Condition = {
	type: 'condition';
	/** A word property(/annotatedField) id, such as lemma, pos, word, etc... */
	name: string;
	/** Comparison type, usually '=' or '!=' */
	operator: '=' | '!=';
	/** Regex to compare the attribute to */
	value: string;
};

export type BooleanOp = {
	type: 'booleanOp';
	/** typically 'OR', 'AND', '|', '&' */
	operator: '|' | '&';
	clauses: (Condition | BooleanOp)[];
};

type Token = {
	leadingXmlTag?: XmlTag;
	trailingXmlTag?: XmlTag;
	expression?: BooleanOp | Condition;
	optional: boolean;
	repeats?: {
		min: number;
		/** When null, maximum repetitions is unbounded */
		max: number | null;
	};
};

/** The result of interpreting a BCQL query */
export type Result = {
	/** The (partial) BCQL query (only set for source and target queries, for expert/advanced) */
	query?: string;
	/** Tokens parsed from the query; undefined means "could not parse for simple/extended/advanced" */
	tokens?: Token[];
	/** Any within clauses on this query. Usually in the form of {[]} */
	withinClauses?: Record<string, Record<string, string | { low: string; high: string }>>;
	/** Target version for this query, or undefined if this is the source query */
	targetVersion?: string;
	/** Relation type for this (target) query, or undefined if this is the source query */
	relationType?: string;
	/** Whether alignment relation target is optional */
	optional?: boolean;
};

function interpretBcqlJson(bcql: string, json: BCQLTextPatternStruct, defaultAnnotation: string): Result[] {
	function _not(clause: BCQLTextPatternNode): Condition {
		const condition = clause.type === 'regex' ? _regex(clause) : clause.type === 'compare' ? _compare(clause) : null;
		if (condition == null) throw new Error('Can only interpret not on regex or comparison');

		// since we're in a _not_ clause, invert the comparator
		condition.operator = condition.operator === '=' ? '!=' : '=';
		return condition;
	}

	// BL4 will return [word="de"] as a single regex node
	function _regex({ annotation, value }: BCQLRegexNode): Condition {
		return {
			type: 'condition',
			name: annotation ?? defaultAnnotation,
			operator: '=',
			value,
		};
	}
	// BL5 will return [word="de"] as a compare node with symbol and string clauses
	function _compare({ clauses, operation, sensitivity }: BCQLCompareNode): Condition {
		if (operation !== '=' && operation !== '!=') throw new Error('Cannot interpret compare operation: ' + operation);

		const [compareWhat, compareWith] = clauses;

		if (compareWhat.type !== 'defval' && compareWhat.type !== 'string' && compareWhat.type !== 'symbol') throw new Error('Cannot interpret compare left clause of type: ' + compareWhat.type);
		if (compareWith.type !== 'string') throw new Error('Cannot interpret compare right clause of type: ' + compareWith.type);
		if (sensitivity != null && sensitivity !== 's' && sensitivity !== 'i') throw new Error('Cannot interpret compare sensitivity: ' + sensitivity);
		let annotation = compareWhat.type === 'defval' ? defaultAnnotation : compareWhat.value;
		return {
			name: annotation,
			operator: operation,
			value: sensitivity === 's' ? '(?-i)' + compareWith.value : compareWith.value,
			type: 'condition',
		};
	}

	function _boolean({ type, clauses }: BCQLAndNode | BCQLOrNode): BooleanOp | null {
		return {
			type: 'booleanOp',
			operator: type === 'and' ? '&' : '|',
			clauses: clauses.map(_TokenPredicateession).filter(c => c != null),
		};
	}

	function _TokenPredicateession(input: BCQLTextPatternStruct): BooleanOp | Condition | null {
		switch (input.type) {
			case 'regex':
				return _regex(input);
			case 'compare':
				return _compare(input);
			case 'not':
				return _not(input.clause);
			case 'and':
			case 'or':
				return _boolean(input);
		}
		//throw new Error('Unknown token expression type: ' + input.type);
		return null; // indicates an error occurred, but we can keep going (for e.g. withinClauses)
	}

	function _sequence(clauses: BCQLQueryNode[]): Token[] | null {
		const tokens: Token[] = [];
		let leadingTag: XmlTag | undefined;
		for (const clause of clauses) {
			if (clause.type === 'tags') {
				const tag = _tags(clause);
				if (leadingTag) return null;
				if (tag.isClosingTag) {
					const previous = tokens.at(-1);
					if (!previous || previous.trailingXmlTag) return null;
					previous.trailingXmlTag = tag;
				} else {
					leadingTag = tag;
				}
				continue;
			}
			const token = _token(clause);
			if (!token) return null;
			if (leadingTag) token.leadingXmlTag = leadingTag;
			leadingTag = undefined;
			tokens.push(token);
		}
		return leadingTag ? null : tokens;
	}

	function interpretTagsAttributes(attributes?: Record<string, BCQLTagAttributeExpressionNode>): Record<string, string | { low: string; high: string }> {
		const r: Record<string, string | { low: string; high: string }> = {};
		if (!attributes) return r;
		for (const [k, v] of Object.entries(attributes)) {
			if (v.type === 'int-range') {
				r[k] = {
					low: v.min == 0 ? '' : v.min.toString(),
					high: v.max == 9999 ? '' : v.max.toString(),
				};
			} else if (v.type === 'string' || v.type === 'integer' || v.type === 'boolean') {
				r[k] = v.value.toString();
			} else {
				r[k] = v.bcqlFragment;
			}
		}
		return r;
	}

	function _posFilter({ producer, operation, filter, invert }: BCQLPositionFilterNode): Result {
		if (invert) throw new Error('Cannot interpret inverted position filter');
		if (operation !== 'within') throw new Error('Unknown position filter operation: ' + operation);
		if (filter.type !== 'tags' && filter.type !== 'overlapping' && filter.type != 'posfilter') throw new Error('Unknown posfilter filter type: ' + filter.type);
		const query = _query(producer);
		query.withinClauses = query.withinClauses ?? {};

		if (filter.type === 'tags') {
			// regular within (e.g. within <s/>)
			query.withinClauses[filter.name.toString()] = interpretTagsAttributes(filter.attributes);
		} else if (filter.type === 'overlapping') {
			// "within (overlap of) all these tags"; combine withinClauses
			if (filter.operation !== 'overlap') throw new Error('Unknown overlapping operation: ' + operation);
			filter.clauses.forEach(c => {
				if (c.type !== 'tags') throw new Error('Unsupported overlapping clause type: ' + c.type);
				query.withinClauses![c.name.toString()] = interpretTagsAttributes(c.attributes);
			});
		} else if (filter.type === 'posfilter') {
			// nested posfilter (A within (B within C)); combine withinClauses
			throw new Error('Cannot interpret nested posfilter');
		}
		return query;
	}

	function _repeat(input: BCQLRepeatNode): Token | null {
		const token = _token(input.clause);
		if (token === null) return null;
		const bounds = repeatBounds(input);
		if (token.repeats) {
			if (bounds.min !== 0 || bounds.max !== 1) throw new Error("Can't repeat a repeated token");
			token.optional = true;
		} else {
			token.repeats = bounds;
		}
		return token;
	}

	function _tags(input: BCQLTagsNode): XmlTag {
		if (input.attributes || input.capture) throw new Error('Unsupported tags attribute or capture');
		if (input.name !== 's') throw new Error('Unsupported tag type: ' + input.name);
		if (input.adjust !== 'leading_edge' && input.adjust !== 'trailing_edge') throw new Error('Unsupported tags adjust: ' + input.adjust);
		return { type: 'xml', name: input.name, isClosingTag: input.adjust === 'trailing_edge' };
	}

	function repeatBounds({ min, max }: { min: number; max?: number }) {
		if (!Number.isInteger(min) || min < 0 || (max != null && (!Number.isInteger(max) || max < min))) {
			throw new Error('Invalid token repetition bounds');
		}
		return { min, max: max ?? null };
	}

	function _token(input: BCQLTextPatternStruct): Token | null {
		switch (input.type) {
			case 'anytoken': // [] or []{min,max}
				return { optional: false, repeats: repeatBounds(input) };

			case 'defval': // _, which generally means []*
				return {
					optional: false,
					repeats: {
						min: 0,
						max: null,
					},
				};

			case 'repeat': // {min,max} or ?, *, +
				return _repeat(input);

			default:
				// Excluded any special token-level nodes; must be a token expression
				const expression = _TokenPredicateession(input);
				if (expression === null) {
					return null;
				}
				return {
					expression,
					optional: false,
				};
		}
	}

	function _query(input: BCQLTextPatternStruct): Result {
		switch (input.type) {
			case 'sequence':
				return {
					query: input.bcqlFragment,
					tokens: _sequence(input.clauses) ?? undefined,
				};

			case 'posfilter': // (within expression)
				return _posFilter(input);

			case 'tags':
				// "show me these tags" (not really within, no query given)
				return {
					query: input.bcqlFragment,
					withinClauses: {
						[input.name]: interpretTagsAttributes(input.attributes),
					},
				};

			case 'overlapping':
				// "show me the overlaps of these tags" (no query given)
				return {
					query: input.bcqlFragment,
					withinClauses: Object.fromEntries(input.clauses.filter(c => c.type === 'tags').map(c => [c.name, interpretTagsAttributes(c.attributes)])),
				};

			default:
				// Must be a single token
				const token = _token(input);
				return {
					query: input.bcqlFragment,
					tokens: token === null ? undefined : [token],
				};
		}
	}

	function _relTarget(input: BCQLRelationTargetNode): Result {
		const clause = input.clause;
		return {
			..._query(clause),
			targetVersion: input.targetVersion,
			relationType: input.relType,
			optional: input.optional,
		};
	}

	function _parallelQuery(bcql: string, input: BCQLTextPatternStruct): Result[] {
		if (input.type == 'relmatch') {
			const isParallel = input.children.every(c => !!c.targetVersion);
			if (!isParallel) throw new Error('Cannot interpret non-parallel relmatch queries in the frontend');
			// Determine what relationtype we're filtering by
			// (must all be the same for the query to be interpretable here)
			let relationType: string | undefined = undefined;
			input.children.forEach(c => {
				if (c.type !== 'reltarget') throw new Error('Unknown relmatch child type: ' + c.type);
				if (relationType === undefined) relationType = c.relType;
				if (relationType !== c.relType) throw new Error('Mismatch in relation types: ' + relationType + ' / ' + c.relType);
			});

			if (!input.parent) throw new Error('Cannot interpret relmatch without a source query');
			const parent = {
				..._query(input.parent),
			};
			const children: Result[] = input.children.map(_relTarget).map((r: Result, index: number) => ({
				...r,
				relationType,
			}));
			return [parent, ...children];
		}

		return [{ ..._query(input) }];
	}

	/** Strip the automatically added rspan(..., 'all') call.
	 *  (added for relations queries using adjusthits=yes so hits cover all matched relations)
	 */
	function stripRspanAll(input: BCQLTextPatternStruct) {
		if (input.type === 'callfunc') {
			if (input.name === 'rspan') {
				if (input.args.length === 2) {
					const secondArg = input.args[1];
					if (secondArg.type === 'string' && secondArg.value === 'all') {
						return input.args[0];
					}
				}
			}
		}
		return input;
	}

	return _parallelQuery(bcql, stripRspanAll(json));
}

const parsePatternCache: Map<string, Result[]> = new Map();

async function parseBcql(
	blacklab: { getParsePattern(indexId: string, pattern: string): PromiseLike<BLParsePatternResponse> },
	indexId: string,
	bcql: string,
	defaultAnnotation: string,
): Promise<Result[]> {
	const cacheKey = indexId + ':::' + bcql;
	if (parsePatternCache.has(cacheKey)) return parsePatternCache.get(cacheKey)!;
	const response = await blacklab.getParsePattern(indexId, bcql);
	const result = interpretBcqlJson(bcql, response.parsed.json, defaultAnnotation);
	parsePatternCache.set(cacheKey, result);
	return result;
}

export { parseBcql };
