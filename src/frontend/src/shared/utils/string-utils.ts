const defaultRegexEscapeOptions = {
	/**
	 * In our inputs, wildcards are special characters that can be used to match any character or sequence of characters.
	 * Are wildcards supposed to be supported in the input? If so, set this to false.
	 *
	 * Defaults to true.
	 * If true, wildcards are escaped:
	 * - * is replaced with \*
	 * - ? is replaced with \?
	 * If false, wildcards are activated:
	 * - * is replaced with .*
	 * - ? is replaced with .
	 */
	escapeWildcards: true,
	/** Default to true. If true, escape | to \|. If false, leave alone. */
	escapePipes: true,
	/** Defaults to true. If true, escape " to \". If false, leave alone. */
	escapeQuotes: true,
};
export type RegexEscapeOptions = Partial<typeof defaultRegexEscapeOptions>;

const regexSpecialChars = new Set(['\\', '^', '$', '#', '@', '&', '~', '<', '>', '+', '.', '(', ')', '{', '}', '[', ']']);
const preservedRegexEscapes = new Set(['|', '*', '?', '"']);

/** Escape special characters in a string for use in a regular expression, the default escaping options are to escape wildcards, pipes, and quotes */
export function escapeRegex(value: string, settings: RegexEscapeOptions = {}) {
	settings = { ...defaultRegexEscapeOptions, ...settings };

	const escapeChar = (char: string) => {
		if (regexSpecialChars.has(char)) return `\\${char}`;
		if (char === '*' || char === '?') return settings.escapeWildcards ? `\\${char}` : char === '*' ? '.*' : '.';
		if (char === '|') return settings.escapePipes ? '\\|' : '|';
		if (char === '"') return settings.escapeQuotes ? '\\"' : '"';
		return char;
	};
	const shouldEscape = (char: string) => {
		if (char === '*' || char === '?') return settings.escapeWildcards;
		if (char === '|') return settings.escapePipes;
		if (char === '"') return settings.escapeQuotes;
		return false;
	};

	let result = '';
	for (let i = 0; i < value.length; i += 1) {
		const char = value[i];
		const next = value[i + 1];
		if (char === '\\' && preservedRegexEscapes.has(next) && !shouldEscape(next)) {
			result += `\\${next}`;
			i += 1;
			continue;
		}
		result += escapeChar(char);
	}
	return result;
}

export function unescapeRegex(value: string, settings: RegexEscapeOptions = {}) {
	settings = { ...defaultRegexEscapeOptions, ...settings };

	const unescapeChar = (char: string) => {
		if (char === '*' || char === '?') return settings.escapeWildcards ? char : `\\${char}`;
		if (char === '|') return settings.escapePipes ? '|' : '\\|';
		if (char === '"') return settings.escapeQuotes ? '"' : '\\"';
		return regexSpecialChars.has(char) ? char : `\\${char}`;
	};

	let result = '';
	for (let i = 0; i < value.length; i += 1) {
		const char = value[i];
		const next = value[i + 1];
		if (char === '\\' && next) {
			result += unescapeChar(next);
			i += 1;
		} else if (!settings.escapeWildcards && char === '.' && next === '*') {
			result += '*';
			i += 1;
		} else {
			result += !settings.escapeWildcards && char === '.' ? '?' : char;
		}
	}
	return result;
}

const defaultLuceneEscapeOptions = {
	/** Defaults to true. If false, unescaped * and ? retain their wildcard meaning. */
	escapeWildcards: true,
	/** Defaults to true. If false, the value is emitted as a Lucene regular expression. */
	escapeRegex: true,
};
export type LuceneEscapeOptions = Partial<typeof defaultLuceneEscapeOptions>;

const luceneSpecialChars = new Set(['+', '-', '&', '|', '!', '(', ')', '{', '}', '[', ']', '^', '"', '~', ':', '\\', '/']);
const preservedLuceneEscapes = new Set(['*', '?']);

/**
 * Escape a value for use as one Lucene query-parser term.
 *
 * Values containing whitespace are quoted and therefore cannot retain wildcard
 * semantics. Regex values are wrapped in Lucene's /.../ delimiters, with only
 * unescaped delimiters encoded.
 */
export function escapeLucene(value: string, options: LuceneEscapeOptions = {}) {
	const settings = { ...defaultLuceneEscapeOptions, ...options };
	if (!settings.escapeRegex) return `/${escapeLuceneRegexDelimiter(value)}/`;
	if (value.match(/\s+/)) return `"${value.replace(/([\\"])/g, '\\$1')}"`;

	let result = '';
	for (let index = 0; index < value.length; index += 1) {
		const char = value[index];
		const next = value[index + 1];
		const shouldEscapeNext = next === '*' || next === '?' ? settings.escapeWildcards : luceneSpecialChars.has(next);
		if (char === '\\' && preservedLuceneEscapes.has(next) && !shouldEscapeNext) {
			result += `\\${next}`;
			index += 1;
			continue;
		}
		if (char === '*' || char === '?') result += settings.escapeWildcards ? `\\${char}` : char;
		else result += luceneSpecialChars.has(char) ? `\\${char}` : char;
	}
	return result;
}

function escapeLuceneRegexDelimiter(value: string): string {
	let result = '';
	let precedingBackslashes = 0;
	for (const char of value) {
		if (char === '/' && precedingBackslashes % 2 === 0) result += '\\';
		result += char;
		precedingBackslashes = char === '\\' ? precedingBackslashes + 1 : 0;
	}
	return result;
}

type SplitString = {
	start: number;
	end: number;
	value: string;
	isQuoted: boolean;
};

/** Encode one value for the search form tokenizer. Only backslashes next to a quote need doubling. */
function quoteSearchTerm(value: string, quoted = /\s/.test(value)) {
	const term = value.replace(/(\\*)"/g, '$1$1\\"');
	return quoted ? '"' + term.replace(/(\\+)$/, '$1$1') + '"' : term;
}

/**
 * Insert a literal corpus value into an annotation input.
 * The query builder takes a regex. Wildcard inputs interpret |, * and ? themselves
 * and escape other regex punctuation when compiling the query.
 */
export function escapeAutocompletionForAnnotation(mode: 'regex' | 'wildcards') {
	if (mode === 'regex') return escapeRegex;
	return (value: string) => {
		const literal = value.replace(/[|*?]/g, '\\$&');
		return quoteSearchTerm(literal);
	};
}

/** In a metadata filter, a quoted term is literal even when it contains * or ?. */
export function escapeAutocompletionForFilter(value: string) {
	return quoteSearchTerm(value, true);
}

/**
 * Tokenizes a string into words.
 * For example strings input in the "Simple Search" input.
 * This works by splitting the string on all whitespace (ignoring it), except where (a part of) the string is enclosed in double quotes (""), between which whitespace is preserved.
 * Double quotes and whitespace that has been used as separator is stripped from the value field of the returned structs.
 * Returned indices use half-open ranges: start is inclusive, end is exclusive (same convention as substring(start, end)).
 * Stripped quotes (not whitespace!) are however still reflected in the start and end properties. (meaning for a string that isQuoted, (end-start) === (value.length + 2))
 * This is because this function is also used to split out (and replace) the currently selected word/sequence of words for autocompleted annotations.
 * Escaped quotes (\") are treated as regular characters.
 * Examples:
 * "split word" behind another few --> ["split word", "behind", "another", "few"]
 * "wild* in split words" and such --> ["wild* in split words", "and", "such"]
 * @param v the input string.
 * @param useQuoteDelimiters whether to use double quotes (") as delimiters or not. If not, the quotes are treated as regular characters.
 */
export const tokenizeString = (value: string, useQuoteDelimiters: boolean): SplitString[] => {
	let i = 0;
	let inQuotes = false;
	let seg = '';
	let start = 0;
	let segs: Array<{ start: number; end: number; value: string; isQuoted: boolean }> = [];
	for (; i < value.length; i++) {
		const c = value[i];
		switch (c) {
			case '"':
				if (useQuoteDelimiters) {
					// Count preceding backslashes to determine if the quote is escaped or not.
					// Even = unescaped, odd = escaped.
					const slashes = seg.match(/\\+$/)?.[0].length ?? 0;
					if (slashes) {
						seg = seg.slice(0, -Math.ceil(slashes / 2));
						if (slashes % 2) {
							seg += c;
							break;
						}
					}
					// start or end of section (possibly both?)
					if (seg) {
						segs.push({ start, end: i + 1, value: seg, isQuoted: inQuotes });
						seg = '';
					}
					inQuotes = !inQuotes;
					start = i;
				} else {
					seg += c;
				}
				break;
			case ' ':
			case '\t':
			case '\r':
			case '\n':
			case '\f':
			case '\v':
				if (inQuotes) seg += c;
				else if (seg) {
					// this character is already no longer a part of the segment - hence no +1 on end
					segs.push({ start, end: i, value: seg, isQuoted: inQuotes });
					seg = '';
				}
				break;
			// ignorable whitespace
			default:
				if (!seg && !inQuotes) start = i;
				seg += c;
				break;
		}
	}
	if (seg) {
		segs.push({ start, end: i, value: seg, isQuoted: inQuotes });
		seg = '';
	}
	return segs;
};
/**
 * See {@link tokenizeString}
 */
export function tokenizedStringValues(value: string, useQuoteDelimiters: boolean): string[] {
	return tokenizeString(value, useQuoteDelimiters).map(seg => seg.value);
}
