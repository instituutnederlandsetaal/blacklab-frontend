const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, dependencies = {}) {
	const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
	const script = source.match(/<script lang="ts">([\s\S]*?)<\/script>/)?.[1] ?? source;
	const compiled = ts.transpileModule(script, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
	const exports = {};
	vm.runInNewContext(compiled, { exports, require: id => dependencies[id] ?? {}, console, Event });
	return exports;
}

test('selecting an annotation searches its literal value alongside typed wildcards', () => {
	const utils = load('utils/index.ts');
	const { getAnnotationPatternString } = load('utils/pattern-utils.ts', { '@/utils': utils });
	const { methods } = load('components/Autocomplete.vue', {
		'@/utils': utils,
		vue: { extend: component => component },
		jquery: { widget() {}, ui: {} },
	}).default;
	const input = { value: 'V* N tail', selectionStart: 4, selectionEnd: 4, dispatchEvent() {} };
	const suggestion = 'N(soort)|"A*?" ' + '\\';
	methods._autocompleteSelected.call({
		...methods, $el: input, formatSuggestion: utils.escapeAutocompletionForAnnotation('wildcards'), useQuoteAsWordBoundary: true,
	}, suggestion);
	const patterns = getAnnotationPatternString({ id: 'pos', type: 'combobox', value: input.value });
	assert.deepEqual(Array.from(patterns), ['pos="V.*"', 'pos="' + utils.escapeRegex(suggestion) + '"', 'pos="tail"']);
});

test('a chosen filter wildcard remains literal when the search URL is restored', () => {
	const utils = load('utils/index.ts');
	const filter = load('components/filters/filterValueFunctions.ts', { '@/utils': utils }).valueFunctions['filter-autocomplete'];
	const parse = load('utils/luceneparser.ts', { 'lucene-query-parser': require('lucene-query-parser'), '@/utils/debug': { debugLog() {} } }).default;
	const input = 'A* ' + utils.escapeAutocompletionForFilter('B?');
	const query = filter.luceneQuery('author', null, input);
	assert.equal(query, 'author:(A* "B?")');
	assert.equal(filter.decodeInitialState('author', null, { author: parse(query)[0] }), input);
});
