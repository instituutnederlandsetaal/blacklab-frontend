/**
 * Small composable codecs for storing typed field state in one URL parameter.
 *
 * Wire-format examples (assuming an arbitrary `context`):
 *
 *   scalar().encode('lemma', context)                         // 'lemma'
 *   array(scalar()).encode(['noun', 'verb'], context)         // 'noun,verb'
 *   record(scalar()).encode({ tense: 'past' }, context)       // 'tense:past'
 *   object({
 *     value: scalar().first(),
 *     caseSensitive: bool().default(false).at('c'),
 *   }).encode({ value: 'Water', caseSensitive: true }, context) // 'Water;c=1'
 *
 * Structured children only need framing when delimiters overlap:
 *
 *   object({ values: array(scalar()).at('v') })
 *     .encode({ values: ['one', 'two'] }, context)            // 'v=one,two'
 *
 * Reserved delimiters and backslashes in scalar values are escaped automatically
 * when the scalar is embedded. Callers should compose codecs rather than parse or
 * escape these strings themselves.
 */

import { codecError, escapeBoundary, findBoundary, splitBoundary, unescapeBoundary, validateKey } from './framing';

type Encoded = string | null;
type DefaultValue<T, Context> = T | ((context: Context) => T);
// Placement only has meaning when this codec is used as an object property.
type Placement = { kind: 'key'; key?: string } | { kind: 'first' };

/** A field only needs these operations once its codec has been built. */
export type CodecFunctions<T, Context> = {
	encode: (value: T, context: Context) => Encoded;
	decode: (payload: Encoded, context: Context) => T;
};

/**
 * Simple equality for json-like structures.
 * More "equivalence" than equality, as we ignore object identity and only check structure and values.
 * Intentionally don't handle complex things like functions, date, symbols etc.
 * Arrays must have the same order of elements to be considered equal.
 * @returns true if the structures are equivalent, false otherwise.
 */
function equalPlain(left: unknown, right: unknown): boolean {
	// Defaults are plain state values, so structural equality is sufficient and
	// avoids serializing a value merely because its object identity changed.
	if (Object.is(left, right)) return true;
	if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((value, index) => equalPlain(value, right[index]));
	if (left && right && typeof left === 'object' && typeof right === 'object') {
		const leftEntries = Object.entries(left);
		const rightEntries = Object.entries(right);
		return (
			leftEntries.length === rightEntries.length && leftEntries.every(([key, value]) => Object.prototype.hasOwnProperty.call(right, key) && equalPlain(value, (right as Record<string, unknown>)[key]))
		);
	}
	return false;
}

/** Resolve dynamic defaults and clone them before exposing them to mutable state. */
function resolveDefault<T, Context>(value: DefaultValue<T, Context>, context: Context): T {
	// Never hand the codec's stored default object/array to mutable state.
	return structuredClone(typeof value === 'function' ? (value as (context: Context) => T)(context) : value);
}

type EmbeddedCodec<T, Context> = CodecFunctions<T, Context> & {
	readonly _placement: Placement;
	readonly _structured: boolean;
};

// A child can start with another child's frame. Leave that frame alone when
// it can't be mistaken for an empty value or a delimiter of our own.
function isFrame(value: string, reserved: string) {
	return value.startsWith('{') && (value === '{}' || value.startsWith('{{') || reserved.split('').some(char => value.includes(char)));
}

function encodeEmbedded(codec: { readonly _structured: boolean }, encoded: string, reserved: string): string {
	if (!codec._structured) return escapeBoundary(encoded, reserved + '{}');
	return encoded === '' || isFrame(encoded, reserved) || reserved.split('').some(char => findBoundary(encoded, char) >= 0) ? `{${encoded}}` : encoded;
}

function decodeEmbedded<T, Context>(codec: EmbeddedCodec<T, Context>, payload: Encoded, context: Context, reserved: string): T {
	if (payload == null) return codec.decode(null, context);
	if (!codec._structured) return codec.decode(unescapeBoundary(payload, reserved + '{}'), context);
	if (!isFrame(payload, reserved)) return codec.decode(payload, context);
	if (!payload.endsWith('}')) codecError('Incomplete structured value.');
	return codec.decode(payload.slice(1, -1), context);
}

export class PersistenceCodec<T, Context = unknown> {
	/** @internal Composition metadata used by parent codecs. */
	readonly _placement: Placement;
	/** @internal Whether this codec needs braces when embedded in another codec. */
	readonly _structured: boolean;
	private readonly functions: CodecFunctions<T, Context>;
	private readonly defaultValue?: DefaultValue<T, Context>;
	private readonly omitPredicate?: (value: T, context: Context) => boolean;

	constructor(
		functions: CodecFunctions<T, Context>,
		options: {
			placement?: Placement;
			defaultValue?: DefaultValue<T, Context>;
			omitPredicate?: (value: T, context: Context) => boolean;
			structured?: boolean;
		} = {},
	) {
		this.functions = functions;
		this._placement = options.placement ?? { kind: 'key' };
		this._structured = options.structured ?? false;
		this.defaultValue = options.defaultValue;
		this.omitPredicate = options.omitPredicate;
	}

	private copy<Next = T>(
		options: {
			functions?: CodecFunctions<Next, Context>;
			placement?: Placement;
			defaultValue?: DefaultValue<Next, Context>;
			omitPredicate?: (value: Next, context: Context) => boolean;
			structured?: boolean;
		} = {},
	): PersistenceCodec<Next, Context> {
		// All fluent modifiers are immutable: a base codec can safely be reused in
		// several shapes with different defaults, placements, or refinements.
		return new PersistenceCodec<Next, Context>(options.functions ?? (this.functions as unknown as CodecFunctions<Next, Context>), {
			placement: options.placement ?? this._placement,
			defaultValue: options.defaultValue,
			omitPredicate: options.omitPredicate,
			structured: options.structured ?? this._structured,
		});
	}

	encode(value: T, context: Context): Encoded {
		// `null` means "omit this value", never an encoded null literal.
		if (this.defaultValue !== undefined) {
			const fallback = resolveDefault(this.defaultValue, context);
			if (equalPlain(value, fallback) || this.omitPredicate?.(value, context)) return null;
		}
		return this.functions.encode(value, context);
	}

	decode(payload: Encoded, context: Context): T {
		if (payload == null && this.defaultValue !== undefined) return resolveDefault(this.defaultValue, context);
		return this.functions.decode(payload, context);
	}

	default(value: DefaultValue<T, Context>): PersistenceCodec<T, Context> {
		// Defaults serve both directions: omit them while encoding and restore them
		// when a parent object has no payload for this child.
		return this.copy({ defaultValue: value });
	}

	omitWhen(predicate: (value: T, context: Context) => boolean): PersistenceCodec<T, Context> {
		// An omitted value decodes as the configured default, which is why this is
		// intentionally unavailable without default().
		if (this.defaultValue === undefined) codecError('omitWhen() requires a default value.');
		return this.copy({ defaultValue: this.defaultValue, omitPredicate: predicate });
	}

	at(key: string): PersistenceCodec<T, Context> {
		// Rename this property on the wire without changing its state-object key.
		validateKey(key, 'Persistence key');
		return this.copy({ defaultValue: this.defaultValue, omitPredicate: this.omitPredicate, placement: { kind: 'key', key } });
	}

	/** Store this property as the required unnamed first entry. Its value may contain '='. */
	first(): PersistenceCodec<T, Context> {
		return this.copy({ defaultValue: this.defaultValue, omitPredicate: this.omitPredicate, placement: { kind: 'first' } });
	}

	/** Apply a transformation to the codec, allowing the runtime type to differ from the persisted type while preserving the underlying encoding and placement. */
	transform<Outer>(mapping: { encode: (value: Outer, context: Context) => T; decode: (value: T, context: Context) => Outer }): PersistenceCodec<Outer, Context> {
		const encodeInner = this.encode.bind(this);
		const decodeInner = this.decode.bind(this);
		return new PersistenceCodec<Outer, Context>(
			{
				encode: (value, context) => encodeInner(mapping.encode(value, context), context),
				decode: (payload, context) => mapping.decode(decodeInner(payload, context), context),
			},
			{ placement: this._placement, structured: this._structured },
		);
	}

	/**
	 * Validate on both encode and decode so invalid runtime state cannot produce
	 * a URL that this same codec would reject when restored.
	 * Runs the check before encoding, and after decoding, and throws an error if the value fails the check.
	 */
	refine(check: (value: T, context: Context) => boolean | string | void): PersistenceCodec<T, Context> {
		const encodeInner = this.encode.bind(this);
		const decodeInner = this.decode.bind(this);
		const validate = (value: T, context: Context) => {
			const result = check(value, context);
			if (result === false) codecError('Persisted value failed validation.');
			if (typeof result === 'string') codecError(result);
			return value;
		};
		return new PersistenceCodec<T, Context>(
			{
				encode: (value, context) => encodeInner(validate(value, context), context),
				decode: (payload, context) => validate(decodeInner(payload, context), context),
			},
			{ placement: this._placement, structured: this._structured },
		);
	}

	/**
	 * Apply a bijective (one-to-one bidirectional) mapping to strings during encode/decode. Allows decoupling the serialized values from the runtime values (e.g. to make them shorter).
	 */
	mapped<const Map extends Readonly<Record<string, string>>>(mapping: Map): PersistenceCodec<keyof Map & string, Context> {
		const reverse = new Map<string, keyof Map & string>();
		for (const [input, output] of Object.entries(mapping)) {
			if (reverse.has(output)) codecError(`Persistence value mapping is not bijective: '${output}' is mapped more than once.`);
			reverse.set(output, input);
		}
		return (this as unknown as PersistenceCodec<string, Context>).transform<keyof Map & string>({
			encode(value) {
				const encoded = mapping[value];
				if (encoded == null) codecError(`Cannot encode unmapped value '${value}'.`);
				return encoded;
			},
			decode(value) {
				const decoded = reverse.get(value);
				if (decoded == null) codecError(`Cannot decode unmapped value '${value}'.`);
				return decoded;
			},
		});
	}
}

export function scalar<Context = unknown>(): PersistenceCodec<string, Context> {
	return new PersistenceCodec({
		encode: value => {
			if (typeof value !== 'string') codecError('Expected a string value.');
			return value;
		},
		decode: payload => {
			if (payload == null) codecError('Missing required string value.');
			return payload;
		},
	});
}

export function bool<Context = unknown>(): PersistenceCodec<boolean, Context> {
	return new PersistenceCodec({
		encode: value => {
			if (typeof value !== 'boolean') codecError('Expected a boolean value.');
			return value ? '1' : '0';
		},
		decode: payload => {
			if (payload === '1') return true;
			if (payload === '0') return false;
			codecError(`Expected boolean value '1' or '0', received '${payload ?? ''}'.`);
		},
	});
}

export function number<Context = unknown>(): PersistenceCodec<number, Context> {
	return new PersistenceCodec({
		encode: value => {
			if (typeof value !== 'number' || !Number.isFinite(value)) codecError('Expected a finite number value.');
			return String(value);
		},
		decode: payload => {
			if (payload == null || !/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(payload)) codecError(`Expected a number, received '${payload ?? ''}'.`);
			const value = Number(payload);
			if (!Number.isFinite(value)) codecError(`Expected a finite number, received '${payload}'.`);
			return value;
		},
	});
}

export function array<Item, Context = unknown>(item: EmbeddedCodec<Item, Context>, separator = ','): PersistenceCodec<Item[], Context> {
	return new PersistenceCodec(
		{
			encode: (values, context) => {
				if (!Array.isArray(values)) codecError('Expected an array value.');
				return values
					.map((value, index) => {
						const encoded = item.encode(value, context);
						if (encoded == null) codecError(`Cannot omit array item ${index}.`);
						return encodeEmbedded(item, encoded, separator);
					})
					.join(separator);
			},
			decode: (payload, context) => {
				if (payload == null) codecError('Missing required array value.');
				if (payload === '') return [];
				return splitBoundary(payload, separator).map(value => decodeEmbedded(item, value, context, separator));
			},
		},
		{ structured: true },
	);
}

export function record<Value, Context = unknown>(valueCodec: EmbeddedCodec<Value, Context>): PersistenceCodec<Record<string, Value>, Context> {
	return new PersistenceCodec(
		{
			encode: (values, context) => {
				if (!values || Array.isArray(values) || typeof values !== 'object') codecError('Expected a record value.');
				const entries: string[] = [];
				for (const [key, value] of Object.entries(values)) {
					const encoded = valueCodec.encode(value, context);
					if (encoded == null) continue;
					entries.push(`${escapeBoundary(key, ';:{}')}:${encodeEmbedded(valueCodec, encoded, ';')}`);
				}
				return entries.join(';');
			},
			decode: (payload, context) => {
				if (payload == null) codecError('Missing required record value.');
				const result = new Map<string, Value>();
				if (payload === '') return {};
				for (const entry of splitBoundary(payload, ';')) {
					const separator = findBoundary(entry, ':');
					if (separator < 1) codecError(`Invalid record entry '${entry}'.`);
					const key = unescapeBoundary(entry.slice(0, separator), ';:{}');
					if (result.has(key)) codecError(`Duplicate record key '${key}'.`);
					result.set(key, decodeEmbedded(valueCodec, entry.slice(separator + 1), context, ';'));
				}
				return Object.fromEntries(result);
			},
		},
		{ structured: true },
	);
}

type CodecShape<State, Context> = { [Key in keyof State]: EmbeddedCodec<State[Key], Context> };

/** Bind the context first so TypeScript can infer the state from the child codecs. */
export function objectWithContext<Context>() {
	return <State extends object>(shape: CodecShape<State, Context>) => objectCodec<State, Context>(shape);
}

export const object = objectWithContext<unknown>();

function objectCodec<State extends object, Context>(shape: CodecShape<State, Context>): PersistenceCodec<State, Context> {
	// Validate the shape once at construction instead of rediscovering collisions
	// during every encode/decode operation.
	const keys = Object.keys(shape) as Array<keyof State & string>;
	const named = new Map<string, keyof State & string>();
	let first: (keyof State & string) | undefined;
	for (const stateKey of keys) {
		const placement = shape[stateKey]._placement;
		if (placement.kind === 'first') {
			if (first !== undefined) codecError('An object codec can only define one first property.');
			first = stateKey;
			continue;
		}
		const wireKey = placement.key ?? stateKey;
		validateKey(wireKey, 'Persistence key');
		if (named.has(wireKey)) codecError(`Object persistence key '${wireKey}' is mapped more than once.`);
		named.set(wireKey, stateKey);
	}

	const functions: CodecFunctions<State, Context> = {
		encode(value, context) {
			if (!value || Array.isArray(value) || typeof value !== 'object') codecError('Expected an object value.');
			const entries: string[] = [];
			if (first !== undefined) {
				const child = shape[first];
				const encoded = child.encode(value[first], context);
				if (encoded == null) codecError('Missing first object value.');
				entries.push(encodeEmbedded(child, encoded, ';'));
			}
			for (const [wireKey, stateKey] of named) {
				const child = shape[stateKey];
				const encoded = child.encode(value[stateKey], context);
				if (encoded != null) entries.push(`${wireKey}=${encodeEmbedded(child, encoded, ';')}`);
			}
			return entries.join(';');
		},
		decode(payload, context) {
			if (payload == null) codecError('Missing required object value.');
			const entries = payload === '' && first === undefined ? [] : splitBoundary(payload, ';');
			const values = new Map<string, string>();
			if (first !== undefined) values.set(first, entries.shift()!);
			for (const entry of entries) {
				const separator = findBoundary(entry, '=');
				if (separator < 1) codecError('Expected a named object property.');
				const key = entry.slice(0, separator);
				const stateKey = named.get(key);
				if (stateKey === undefined) codecError(`Unsupported object key '${key}'.`);
				if (values.has(stateKey)) codecError(`Duplicate object key '${key}'.`);
				values.set(stateKey, entry.slice(separator + 1));
			}
			return Object.fromEntries(keys.map(key => [key, decodeEmbedded(shape[key], values.get(key) ?? null, context, ';')])) as State;
		},
	};
	return new PersistenceCodec(functions, { structured: true });
}

/** The value owns everything after the first separator. Escape ':' in keys so variant tags remain distinct. */
export function keyed<Value, Context = unknown>(child: EmbeddedCodec<Value, Context>, separator: '=' | ':' = '='): PersistenceCodec<{ key: string; value: Value }, Context> {
	return new PersistenceCodec(
		{
			encode({ key, value }, context) {
				if (!key) codecError('Missing persistence key.');
				const encoded = child.encode(value, context);
				if (encoded == null) codecError('Missing keyed value.');
				return escapeBoundary(key, ':={}') + separator + encoded;
			},
			decode(payload, context) {
				if (payload == null) codecError('Missing keyed value.');
				const i = findBoundary(payload, separator);
				if (i < 1) codecError('Expected a key and value.');
				return { key: unescapeBoundary(payload.slice(0, i), ':={}'), value: child.decode(payload.slice(i + 1), context) };
			},
		},
		{ structured: child._structured },
	);
}
