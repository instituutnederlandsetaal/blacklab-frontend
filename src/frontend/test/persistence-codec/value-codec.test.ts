import { describe, expect, expectTypeOf, test } from 'vitest';

import { array, bool, keyed, object, objectWithContext, record, scalar } from '@/shared/persistence-codec';

describe('persistence codec primitives', () => {
	test('object codecs omit defaults and round-trip escaped record values', () => {
		const codec = object({
			value: scalar().default(''),
			caseSensitive: bool().default(false).at('c'),
			values: record(scalar()).default({}).at('v'),
		});
		const state = { value: '', caseSensitive: true, values: { a: 'b', c: 'd;e', escaped: 'x\\y' } };
		const encoded = codec.encode(state, undefined);

		expect(encoded).toBe('c=1;v={a:b;c:d\\;e;escaped:x\\\\y}');
		expect(codec.decode(encoded, undefined)).toEqual(state);
	});

	test('object codecs read the first entry as a value even when it resembles a named property', () => {
		const codec = object({ named: scalar().at('n'), text: scalar().first() });
		const state = { named: 'named', text: 'n=literal' };

		expect(codec.encode(state, undefined)).toBe('n=literal;n=named');
		expect(codec.decode('n=literal;n=named', undefined)).toEqual(state);
	});

	test('escaped arrays round-trip reserved characters successfully', () => {
		const codec = array(scalar());
		const state = ['plain', 'comma,value', 'semi;value', 'equals=value', 'brace{value}', 'slash\\value'];
		const encoded = codec.encode(state, undefined);

		expect(codec.decode(encoded, undefined)).toEqual(state);
	});

	test('frames nested lists only where separators overlap and keeps escaped keys distinct from tags', () => {
		const codec = array(keyed(array(scalar())));
		const state = [
			{ key: 'word', value: ['one'] },
			{ key: 'a:b=c', value: ['two', 'three'] },
			{ key: 'word', value: ['comma,value'] },
		];
		const encoded = codec.encode(state, undefined);
		expect(encoded).toBe(String.raw`word=one,{a\:b\=c=two,three},word=comma\,value`);
		expect(codec.decode(encoded, undefined)).toEqual(state);
	});

	test('mapped scalar codecs decode values and reject ambiguous mappings', () => {
		expect(scalar().mapped({ strict: 's', permissive: 'p' }).decode('p', undefined)).toBe('permissive');
		expect(() => scalar().mapped({ one: 'x', two: 'x' })).toThrow("Persistence value mapping is not bijective: 'x' is mapped more than once.");
	});

	test('record codecs preserve an own __proto__ property without mutating the prototype', () => {
		const prototypeRecord = Object.fromEntries([['__proto__', 'value']]);
		const restoredPrototypeRecord = record(scalar()).decode(record(scalar()).encode(prototypeRecord, undefined), undefined);
		expect(restoredPrototypeRecord).toEqual(prototypeRecord);
		expect(Object.getPrototypeOf(restoredPrototypeRecord)).toBe(Object.prototype);
		expect(Object.hasOwn(restoredPrototypeRecord, '__proto__')).toBe(true);
	});

	test('codec object defaults are cloned for each decode', () => {
		const defaultValue = { known: '', nested: { value: 'default' } };
		const defaultCodec = object({ known: scalar().default('') })
			.transform<typeof defaultValue>({ encode: value => ({ known: value.known }), decode: value => ({ ...value, nested: { value: 'default' } }) })
			.default(defaultValue);
		const restoredDefault = defaultCodec.decode(null, undefined);
		restoredDefault.nested.value = 'changed';
		expect(defaultCodec.decode(null, undefined).nested.value).toBe('default');
	});

	test('custom and contextual defaults are omitted and restored', () => {
		const defaultValue = { known: '', nested: { value: 'default' } };
		const defaultCodec = object({ known: scalar().default('') })
			.transform<typeof defaultValue>({ encode: value => ({ known: value.known }), decode: value => ({ ...value, nested: { value: 'default' } }) })
			.default(defaultValue)
			.omitWhen(value => !value.known.trim());
		expect(defaultCodec.encode({ known: '  ', nested: { value: 'changed' } }, undefined)).toBeNull();
		const contextual = scalar<{ fallback: string }>().default(({ fallback }) => fallback);
		expect(contextual.encode('configured', { fallback: 'configured' })).toBeNull();
		expect(contextual.decode(null, { fallback: 'configured' })).toBe('configured');
	});

	test('binds the context while inferring the state of nested codecs', () => {
		type Context = { fallback: string; limit: number };
		const contextual = objectWithContext<Context>();
		const item = contextual({
			name: scalar<{ fallback: string }>().default(({ fallback }) => fallback),
			active: bool(),
		});
		const codec = contextual({ items: array(item) }).refine((state, context) => {
			expectTypeOf(context).toEqualTypeOf<Context>();
			expectTypeOf(state).toEqualTypeOf<{ items: { name: string; active: boolean }[] }>();
			return state.items.length <= context.limit;
		});
		const context = { fallback: 'word', limit: 1 };
		const value = { items: [{ name: 'word', active: true }] };
		expect(codec.decode(codec.encode(value, context), context)).toEqual(value);
		expectTypeOf<typeof codec.decode>().parameter(1).toEqualTypeOf<Context>();
		const plain = scalar();
		expectTypeOf<typeof plain.decode>().parameter(1).toBeUnknown();
		// @ts-expect-error The outer codec must supply the context of its children.
		object({ items: array(item) });
		// @ts-expect-error The bound context has no locale.
		contextual({ value: scalar<{ locale: string }>() });
	});

	test('strict object codecs reject duplicate and unsupported keys', () => {
		expect(() => object({ value: scalar().at('v') }).decode('v=one;v=two', undefined)).toThrow("Duplicate object key 'v'.");
		expect(() => object({ first: scalar().at('v'), second: scalar().at('v') })).toThrow("Object persistence key 'v' is mapped more than once.");
		expect(() => object({ first: scalar().first(), second: scalar().first() })).toThrow('An object codec can only define one first property.');
		expect(() => object({ value: scalar().first() }).decode('one;two', undefined)).toThrow('Expected a named object property.');
		expect(() => object({ value: scalar().at('v') }).decode('v=one;unknown=one', undefined)).toThrow("Unsupported object key 'unknown'.");
	});

	test('structured codecs reject reserved characters and incomplete escapes', () => {
		expect(() => object({ value: scalar().at('v') }).decode('v=a{;unknown=x}', undefined)).toThrow("Persisted value contains unescaped reserved character '{'.");
		expect(() => array(scalar()).decode('one\\', undefined)).toThrow('Persisted value ends with an incomplete escape.');
	});
});
