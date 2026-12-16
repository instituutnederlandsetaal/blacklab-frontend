import { describe, expect, test } from 'vitest';

import { COLLOCATION_FIELD_OUTPUTS, createCollocationTarget, createSearchTarget, docsSearchTarget, hitsSearchTarget, searchTarget } from '@/features/form/model/targets';
import type { FieldController } from '@/features/form/model/types/form-controllers';
import { isValidEmission, type FormEmission, type FormIssue, type FormOutputName } from '@/features/form/model/types/form-output';

import { TestTextField, createTestBuilder, createTestRuntime, testTextController, testTextCodec, type TestTextFieldConfig, type TestTextFieldState } from './helpers';

import { filter, rawCql, within } from '@/shared/blacklab-query/nodes';

import ContainerRenderer from '@/features/form/ui/ContainerRenderer.vue';

describe('form output acceptance', () => {
	type TestController = FieldController<string, TestTextFieldState, TestTextFieldConfig>;

	function createController(outputs: readonly FormOutputName[], collect: TestController['collect']): TestController {
		return { ...testTextController, kind: `target-test-${outputs.join('-')}`, outputs, collect };
	}

	function compileControllers(...controllers: TestController[]) {
		const builder = createTestBuilder();
		const form = builder.newForm('search.form', ContainerRenderer, {});
		controllers.forEach((controller, index) => {
			form.addChildren(
				builder.newField(`search.field.${index}`, controller, TestTextField, {
					annotationId: `annotation-${index}`,
					displayName: `Field ${index}`,
				}),
			);
		});
		return createTestRuntime(builder).compile(form.id);
	}

	test('validates collocation discriminators and safe context shapes at the form boundary', () => {
		expect(isValidEmission({ name: 'collpatt', value: rawCql('[lemma="ship"]') })).toBe(true);
		expect(isValidEmission({ name: 'colltype', value: 'proximity' })).toBe(true);
		expect(isValidEmission({ name: 'context', value: 0 })).toBe(true);
		expect(isValidEmission({ name: 'context', value: '3:4' })).toBe(true);
		expect(isValidEmission({ name: 'sensitive', value: false })).toBe(false);
		for (const name of ['within', 'reltype'] as const) {
			expect(isValidEmission({ name, value: 'value' })).toBe(true);
			expect(isValidEmission({ name, value: 1 })).toBe(false);
		}
		expect(isValidEmission({ name: 'scorertype', value: 'coll-dice' })).toBe(true);
		expect(isValidEmission({ name: 'collpatt', value: '[lemma="ship"]' })).toBe(false);
		expect(isValidEmission({ name: 'colltype', value: 'unknown' })).toBe(false);
		expect(isValidEmission({ name: 'context', value: null })).toBe(false);
		expect(isValidEmission({ name: 'context', value: -1 })).toBe(false);
		expect(isValidEmission({ name: 'context', value: [3] })).toBe(false);
		expect(isValidEmission({ name: 'context', value: 2_147_483_648 })).toBe(false);
		expect(isValidEmission({ name: 'context', value: '3:2147483648' })).toBe(false);
		expect(isValidEmission({ name: 'annotation', value: 'word' })).toBe(false);
	});

	test('reports unknown, undeclared, malformed, and unsupported values while retaining unrelated valid outputs', () => {
		const controller = createController(['patt', 'collpatt', 'filter', 'searchfield'], (_config, _runtime, _state, emit) => {
			const rawEmit = emit as unknown as (name: string, value: unknown) => void;
			rawEmit('unknown', 'value');
			rawEmit('group', [' field:author ']);
			emit('collpatt', rawCql('[lemma="novel"]'));
			rawEmit('filter', { type: 'lucene-field' });
			emit('patt', rawCql(' [word="water"] '));
			emit('searchfield', ' contents ');
		});
		const compiled = compileControllers(controller);

		expect(compiled.params).toEqual({ group: 'field:author', patt: '[word="water"]', searchfield: 'contents' });
		expect(compiled.issues).toEqual([
			{ severity: 'warning', message: "Controller for 'search.field.0' emitted unknown output 'unknown'; ignoring it." },
			{ severity: 'warning', message: "Controller for 'search.field.0' emitted undeclared output 'group'." },
			{ severity: 'warning', message: "Controller for 'search.field.0' emitted malformed output 'filter'; ignoring it." },
			{ severity: 'warning', message: "The form target does not accept output 'collpatt'; ignoring it." },
		]);
	});

	test('ignores supported undefined values without an issue', () => {
		const controller = createController(['patt'], (_config, _runtime, _state, emit) => {
			(emit as unknown as (name: string, value: unknown) => void)('patt', undefined);
		});

		expect(compileControllers(controller)).toMatchObject({ params: {}, issues: [] });
	});

	test('does not preflight declarations that never emit', () => {
		const controller = createController(['collpatt'], () => {});
		const compiled = compileControllers(controller);

		expect(compiled).toMatchObject({ params: {}, issues: [] });
	});

	test('isolates controller failures while preserving later query and preset contributions', () => {
		const first = {
			...createController(['patt'], (_config, _runtime, _state, emit) => {
				emit('patt', rawCql('[word="water"]'));
				throw new Error('broken collection');
			}),
			persistence: {
				...testTextController.persistence,
				codec: testTextCodec.refine(() => {
					throw new Error('broken persistence');
				}),
			},
			getResultPreset: () => 'table',
		} satisfies TestController;
		const last = {
			...createController(['filter'], (_config, _runtime, _state, emit) => emit('filter', filter('author', 'literal', 'Austen')!)),
			getResultPreset: () => 'tokens' as const,
		} satisfies TestController;

		const compiled = compileControllers(
			first,
			{
				...testTextController,
				getResultPreset() {
					throw new Error('broken preset');
				},
			},
			last,
		);

		expect(compiled.params).toEqual({ patt: '[word="water"]', filter: 'author:(Austen)' });
		expect(compiled.resultPreset).toBe('tokens');
		expect(compiled.summaries).toEqual([]);
		expect(compiled.issues.filter(issue => issue.severity === 'error').map(issue => issue.message)).toEqual([
			"Controller for 'search.field.0' failed: broken collection",
			"Controller for 'search.field.1' failed: broken preset",
			"Could not persist 'annotation-0' for controller 'search.field.0': broken persistence",
		]);
	});

	test('rejects malformed recursive CQL instead of throwing during target compilation', () => {
		const controller = createController(['patt'], (_config, _runtime, _state, emit) => {
			(emit as unknown as (name: string, value: unknown) => void)('patt', { type: 'cql-raw', cql: null });
		});
		const compiled = compileControllers(controller);

		expect(compiled.params).toEqual({});
		expect(compiled.issues).toContainEqual({ severity: 'warning', message: "Controller for 'search.field.0' emitted malformed output 'patt'; ignoring it." });
	});
});

function emission<Name extends FormOutputName>(name: Name, value: FormEmission<Name>['value']): FormEmission<Name> {
	return { name, value } as FormEmission<Name>;
}

describe('search target compilation', () => {
	test('normalizes values, concatenates group and sort, and keeps first valid scalar values', () => {
		const issues: FormIssue[] = [];
		const params = searchTarget.compile(
			[
				emission('searchfield', '   '),
				emission('searchfield', ' contents '),
				emission('searchfield', 'ignored'),
				emission('patt', rawCql('   ')),
				emission('patt', rawCql(' [word="water"] ')),
				emission('patt', rawCql('[lemma="water"]')),
				emission('filter', filter('author', 'literal', 'Austen')!),
				emission('group', null),
				emission('group', [' field:author ', '', 'hit:lemma']),
				emission('sort', []),
				emission('sort', [' field:title ', '-hit:word']),
				emission('withspans', true),
			],
			issues,
		);

		expect(params).toEqual({
			patt: '[word="water"]',
			filter: 'author:(Austen)',
			searchfield: 'contents',
			group: 'field:author,hit:lemma',
			sort: 'field:title,-hit:word',
			withspans: true,
		});
		expect(issues).toEqual([
			{ severity: 'warning', message: "Ignoring repeated non-empty output 'searchfield'." },
			{ severity: 'warning', message: "Ignoring repeated non-empty output 'patt'." },
		]);
	});

	test('writes null only for present empty group and sort outputs', () => {
		const issues: FormIssue[] = [];

		expect(searchTarget.compile([emission('group', null), emission('sort', ['  '])], issues)).toEqual({ group: null, sort: null });
		expect(issues).toEqual([]);
	});

	test('treats repeated withspans as the same idempotent request', () => {
		const issues: FormIssue[] = [];

		expect(searchTarget.compile([emission('withspans', true), emission('withspans', true)], issues)).toEqual({ withspans: true });
		expect(issues).toEqual([]);
	});

	test('applies the default search field when no field is emitted', () => {
		const target = createSearchTarget({ defaultSearchfield: ' contents ' });
		expect(target.compile([], [])).toEqual({ searchfield: 'contents' });
	});

	test('declares endpoint families for generic and explicit-view targets', () => {
		expect(searchTarget.supportedEndpoints).toEqual(['hits', 'docs', 'hits-grouped', 'docs-grouped']);
		expect(hitsSearchTarget).toMatchObject({ targetView: 'hits', supportedEndpoints: ['hits', 'hits-grouped'] });
		expect(docsSearchTarget).toMatchObject({ targetView: 'docs', supportedEndpoints: ['docs', 'docs-grouped'] });
	});
});

describe('collocation target compilation', () => {
	test('defaults the collocation type and group but leaves an omitted window to BlackLab', () => {
		const target = createCollocationTarget(' lemma ');
		const issues: FormIssue[] = [];
		const params = target.compile([emission('patt', rawCql(' [word="ship"] '))], issues);

		expect(target).toMatchObject({
			acceptedFieldOutputs: COLLOCATION_FIELD_OUTPUTS,
			targetView: 'hits',
			supportedEndpoints: ['collocations'],
		});
		expect(params).toEqual({
			patt: '[word="ship"]',
			colltype: 'proximity',
			group: 'hit:lemma:i',
		});
		expect(issues).toEqual([]);
	});

	test('compiles both patterns, filters, endpoint within, context pairs, and sort', () => {
		const target = createCollocationTarget('word');
		const issues: FormIssue[] = [];
		const params = target.compile(
			[
				emission('patt', rawCql(' [word="ship"] ')),
				emission('collpatt', rawCql(' [lemma="boat"] ')),
				emission('filter', filter('author', 'literal', 'Austen')!),
				emission('searchfield', ' contents__en '),
				emission('context', '3:4'),
				emission('within', ' s '),
				emission('group', ['hit:lemma:i', 'hit:pos:s']),
				emission('scorertype', 'coll-salience'),
				emission('sort', [' -size ', 'identity']),
			],
			issues,
		);

		expect(params).toEqual({
			patt: '[word="ship"]',
			collpatt: '[lemma="boat"]',
			filter: 'author:(Austen)',
			searchfield: 'contents__en',
			colltype: 'proximity',
			context: '3:4',
			within: 's',
			group: 'hit:lemma:i,hit:pos:s',
			scorertype: 'coll-salience',
			sort: '-size,identity',
		});
		expect(issues).toEqual([]);
	});

	test('retains zero before later context conflicts', () => {
		const target = createCollocationTarget('word');
		const issues: FormIssue[] = [];
		const params = target.compile([emission('patt', rawCql('[word="ship"]')), emission('context', 0), emission('context', 2)], issues);

		expect(params).toMatchObject({ context: 0 });
		expect(issues).toEqual([{ severity: 'warning', message: "Ignoring repeated non-empty output 'context'." }]);
	});

	test('checks the combined context and boundary after applying the restored context', () => {
		const issues: FormIssue[] = [];
		createCollocationTarget('word').compile([emission('patt', rawCql('[]')), emission('within', 'p'), emission('context', 3)], issues, { context: 's' });
		expect(issues).toEqual([{ severity: 'error', message: 'collocations.conflictingContext' }]);
	});

	test('keeps endpoint within separate from a CQL within wrapper', () => {
		const target = createCollocationTarget('word');
		const issues: FormIssue[] = [];
		const params = target.compile([emission('patt', { type: 'and', children: [rawCql('[word="ship"]'), within('article')] }), emission('within', 's')], issues);

		expect(params.patt).toContain('within <article/>');
		expect(params.within).toBe('s');
		expect(issues).toEqual([]);
	});

	test('reports a relation parameter on proximity collocations and preserves the usable parameters', () => {
		const target = createCollocationTarget('word');
		const issues: FormIssue[] = [];
		const params = target.compile([emission('patt', rawCql('[word="ship"]')), emission('reltype', 'aligns')], issues);

		expect(params).toMatchObject({ patt: '[word="ship"]', colltype: 'proximity' });
		expect(params).not.toHaveProperty('reltype');
		expect(issues).toEqual([{ severity: 'error', message: "Output 'reltype' is not valid for proximity collocations; ignoring it." }]);
	});

	test.each(['relsources', 'reltargets'] as const)('compiles %s with the keyword and relation filter', colltype => {
		const target = createCollocationTarget('word');
		const issues: FormIssue[] = [];
		const params = target.compile([emission('patt', rawCql('[word="ship"]')), emission('colltype', colltype), emission('context', 3), emission('within', 's'), emission('reltype', 'aligns')], issues);

		expect(params).toEqual({ patt: '[word="ship"]', colltype, reltype: 'aligns', group: 'hit:word:i' });
		expect(issues).toEqual([{ severity: 'error', message: 'collocations.unsupportedType' }]);
	});
});
