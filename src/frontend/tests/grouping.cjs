const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/utils/grouping.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const groupingExports = {};
vm.runInNewContext(compiled, { exports: groupingExports, require: () => ({}), console });
const { parseGroupBy, serializeSortByOrGroupBy, isValidGroupBy } = groupingExports;
const parse = input => parseGroupBy([input])[0];
const apply = (...groups) => Array.from(serializeSortByOrGroupBy(groups.filter(isValidGroupBy)));

test('Explore frequency and n-gram grouping survives Apply and can still be edited', () => {
	const group = parse('hit:lemma');
	assert.equal(group.caseSensitive, true);
	assert.deepEqual(apply(group), ['hit:lemma']);
	group.caseSensitive = false;
	assert.deepEqual(apply(group), ['hit:lemma:i']);
	group.context.whichTokens = 'first';
	assert.deepEqual(apply(group), ['context:lemma:i:H1-1']);
});

test('all-token aliases share one editable state and serialize as hit, before or after', () => {
	for (const [alias, canonical] of [
		['context:word:i:H', 'hit:word:i'], ['context:word:s:B', 'before:word'],
		['context:word:i:A', 'after:word:i'], ['left:word', 'before:word'],
		['right:contents__nl%lemma', 'after:contents__nl%lemma'],
	]) {
		assert.deepEqual(parse(alias), parse(canonical));
		assert.deepEqual(apply(parse(alias)), [canonical]);
		assert.deepEqual(apply(parse(canonical)), [canonical]);
	}
});

test('a single context position selects exactly one word', () => {
	const group = parse('context:word:s:E2');
	assert.equal(group.context.start, 2);
	assert.equal(group.context.end, 2);
	assert.deepEqual(apply(group), ['context:word:s:E2-2']);
});

test('unsupported criteria survive applying an edit to another group', () => {
	const inputs = [
		'decade:year', 'context:word:s:H2-', 'context:word:s:H1;E1', 'context:word:s:B3-1', 'context:word:s:E', 'hit', 'before',
		'hit:word:ci', 'context:word:di:H1-2', 'capture:word:ci:name', 'capture:word:i:name:unknown',
		'span-attribute:s:class:di', 'context:word:s:B1-2:extra', 'docid',
	];
	const groups = inputs.map(parse);
	assert.ok(groups.every(g => g.type === 'custom'));
	const editable = parse('context:word:i:B1-2');
	editable.context.end = 3;
	assert.deepEqual(apply(...groups, editable), [...inputs, 'context:word:i:B1-3']);
});

test('properties produced by the grouping controls reopen as editable criteria', () => {
	for (const input of ['hit:contents%word:i', 'context:lemma:s:B1-3', 'field:author:i', 'span-attribute:with-spans[p]:lang:i']) {
		const group = parse(input);
		assert.notEqual(group.type, 'custom');
		assert.deepEqual(apply(group), [input]);
	}
});

test('capture criteria emitted by the editor reopen with the same settings', () => {
	const results = { summary: { pattern: {
		fieldName: 'contents__en',
		matchInfos: { alignment: { type: 'relation', targetField: 'contents__nl' } },
	} } };
	for (const relation of [undefined, 'source', 'target', 'full']) {
		const label = relation ? 'alignment' : 'phrase';
		const fieldName = relation === 'target' ? 'contents__nl' : 'contents__en';
		for (const caseSensitive of [false, true]) {
			const group = { type: 'context', annotation: 'lemma', fieldName, caseSensitive, context: { type: 'label', label, relation } };
			const [property] = apply(group);
			const [parsed] = parseGroupBy([property], results);
			assert.deepEqual({ ...parsed, context: { ...parsed.context } }, group);
			assert.deepEqual(apply(parsed), [property]);
		}
	}
});
