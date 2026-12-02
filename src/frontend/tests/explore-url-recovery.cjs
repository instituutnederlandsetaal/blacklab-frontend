const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const modules = {
	'memoize-decorator': (_target, _key, descriptor) => descriptor,
	'clone-deep': value => value,
	'vuex-typex': { getStoreBuilder: () => ({ module: () => ({ state: () => ({}), read: fn => fn, commit: fn => fn }) }) },
	'@/store/util/url-state-parser-base': class {},
	'@/utils': { uiTypeSupport: { explore: { ngram: {} } }, getCorrectUiType: () => 'text' },
	'@/store/search/corpus': { get: { allAnnotationsMap: () => ({ word: {}, lemma: {} }) } },
	'@/store/search/ui': { getState: () => ({ search: { advanced: { enabled: false } }, explore: { defaultSearchAnnotationId: 'word' } }) },
	'@/store/search/form/interface': { defaults: { form: 'search', patternMode: 'simple', exploreMode: 'corpora' } },
	'@/store/search/results/global': { getState: () => ({ pageSize: 20 }) },
};
function loadModule(file) {
	const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
	const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, experimentalDecorators: true, esModuleInterop: true } }).outputText;
	const exports = {};
	vm.runInNewContext(compiled, { exports, require: id => modules[id] || {}, console });
	return exports;
}

modules['@/utils/grouping'] = loadModule('utils/grouping.ts');
const explore = modules['@/store/search/form/explore'] = loadModule('store/search/form/explore.ts');
const Parser = loadModule('store/search/util/url-state-parser.ts').default;

function parser(group, mode, pattern = '[]') {
	const p = Object.create(Parser.prototype);
	const values = {
		getString: (key, fallback) => key === 'group' ? group.join(',') : fallback,
		getNumber: (_key, fallback) => fallback,
		expertPattern: { query: pattern }, _interfaceStateFromUrl: { form: 'explore', exploreMode: mode },
		_parsedCql: [{ tokens: [{ expression: null }] }], filters: {}, gap: { value: '' },
		simplePattern: null, extendedPattern: null, advancedPattern: null, viewedResults: 'hits',
	};
	for (const [key, value] of Object.entries(values)) Object.defineProperty(p, key, { value, configurable: true });
	return p;
}

test('frequency and ngram restore legacy and canonical groups and both submit the canonical form', () => {
	for (const group of ['hit:lemma', 'hit:lemma:s', 'context:lemma:s:H']) {
		const frequency = parser([group], 'frequency');
		assert.equal(frequency.frequencies.annotationId, 'lemma');
		assert.equal(frequency.interface.form, 'explore');
		const ngram = parser([group], 'ngram');
		assert.equal(ngram.ngrams.groupAnnotationId, 'lemma');
		assert.equal(ngram.interface.form, 'explore');
		assert.equal(explore.get.frequency.groupBy({ frequency: frequency.frequencies }), 'hit:lemma');
		assert.equal(explore.get.ngram.groupBy({ ngram: ngram.ngrams }), 'hit:lemma');
	}
});

test('unrepresentable Explore groups fall back to Search without changing results grouping', () => {
	for (const group of [[], ['hit:lemma:i'], ['context:lemma:i:H'], ['context:lemma:s:B'], ['context:contents__nl%lemma:s:H'], ['hit:lemma:s', 'field:title']]) {
		for (const mode of ['frequency', 'ngram']) {
			const pattern = mode === 'frequency' ? '[]' : '[lemma="bird"] []';
			const p = parser(group, mode, pattern);
			assert.equal(p.interface.form, 'search');
			assert.equal(p.interface.patternMode, 'expert');
			assert.equal(p.expertPattern.query, pattern);
			assert.deepEqual(Array.from(p.view('hits').groupBy), group);
		}
	}
});

test('an empty Explore form stays in Explore', () => {
	for (const mode of ['frequency', 'ngram']) assert.equal(parser([], mode, '').interface.form, 'explore');
});
