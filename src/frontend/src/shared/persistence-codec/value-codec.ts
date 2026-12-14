/**
 * Small composable codecs for storing typed field state in one URL parameter.
 *
 * Wire-format examples (assuming an arbitrary `context`):
 *
 *   scalar().encode('lemma', context)                         // 'lemma'
 *   array(scalar()).encode(['noun', 'verb'], context)         // 'noun,verb'
 *   record(scalar()).encode({ tense: 'past' }, context)       // 'tense:past'
 *   object({
 *     value: scalar().atRoot(),
 *     caseSensitive: bool().default(false).at('c'),
 *   }).encode({ value: 'Water', caseSensitive: true }, context) // 'Water;c=1'
 *
 * Structured children are brace-framed, so delimiters remain unambiguous:
 *
 *   object({ values: array(scalar()).at('v') })
 *     .encode({ values: ['one', 'two'] }, context)            // 'v={one,two}'
 *
 * Reserved delimiters and backslashes in scalar values are escaped automatically
 * when the scalar is embedded. Callers should compose codecs rather than parse or
 * escape these strings themselves.
 */

import { codecError, escapeBoundary, findBoundary, splitBoundary, unescapeBoundary, validateKey } from './framing';

type Encoded = string | null;
type DefaultValue<T, Context> = T | ((context: Context) => T);
// Placement only has meaning when this codec is used as an object property.
type Placement = { kind: 'key'; key?: string } | { kind: 'root' };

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

function encodeEmbedded(codec: { readonly _structured: boolean }, encoded: string, reserved: string): string {
	// Braces identify a complete structured child; scalar children only need the
	// delimiters reserved by their parent escaped.
	return codec._structured ? `{${encoded}}` : escapeBoundary(encoded, reserved + '{}');
}

function decodeEmbedded<T, Context>(codec: EmbeddedCodec<T, Context>, payload: Encoded, context: Context, reserved: string): T {
	if (payload == null) return codec.decode(null, context);
	if (codec._structured) {
		if (!payload.startsWith('{') || !payload.endsWith('}')) codecError('Expected a brace-framed structured value.');
		return codec.decode(payload.slice(1, -1), context);
	}
	return codec.decode(unescapeBoundary(payload, reserved + '{}'), context);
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

	atRoot(): PersistenceCodec<T, Context> {
		// Store this property as the object's unnamed leading value. Object codecs
		// allow at most one root property.
		return this.copy({ defaultValue: this.defaultValue, omitPredicate: this.omitPredicate, placement: { kind: 'root' } });
	}

	transform<Outer>(mapping: { encode: (value: Outer, context: Context) => T; decode: (value: T, context: Context) => Outer }): PersistenceCodec<Outer, Context> {
		// Preserve the inner codec's placement and framing while exposing another
		// state type to callers.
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

	refine(check: (value: T, context: Context) => boolean | string | void): PersistenceCodec<T, Context> {
		// Validate on both encode and decode so invalid runtime state cannot produce
		// a URL that this same codec would reject when restored.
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

	mapped<const Map extends Readonly<Record<string, string>>>(mapping: Map): PersistenceCodec<keyof Map & string, Context> {
		// Compact a closed set of string values while retaining their literal type.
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
			if (payload == null || !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(payload)) codecError(`Expected a number, received '${payload ?? ''}'.`);
			const value = Number(payload);
			if (!Number.isFinite(value)) codecError(`Expected a finite number, received '${payload}'.`);
			return value;
		},
	});
}

export function array<Item, Context = unknown>(item: EmbeddedCodec<Item, Context>): PersistenceCodec<Item[], Context> {
	return new PersistenceCodec(
		{
			encode: (values, context) => {
				if (!Array.isArray(values)) codecError('Expected an array value.');
				return values
					.map((value, index) => {
						const encoded = item.encode(value, context);
						if (encoded == null) codecError(`Cannot omit array item ${index}.`);
						return encodeEmbedded(item, encoded, ',');
					})
					.join(',');
			},
			decode: (payload, context) => {
				if (payload == null) codecError('Missing required array value.');
				if (payload === '') return [];
				return splitBoundary(payload, ',').map(value => decodeEmbedded(item, value, context, ','));
			},
		},
		{ structured: true },
	); // Arrays require framing when nested because they own `,`.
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
	); // Records require framing when nested because they own `;` and `:`.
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
	const wireKeys = new Set<string>();
	let rootProperties = 0;
	for (const stateKey of keys) {
		const child = shape[stateKey];
		const placement = child._placement;
		if (placement.kind === 'root') {
			rootProperties += 1;
			continue;
		}
		const wireKey = placement.key ?? stateKey;
		validateKey(wireKey, 'Persistence key');
		if (wireKeys.has(wireKey)) codecError(`Object persistence key '${wireKey}' is mapped more than once.`);
		wireKeys.add(wireKey);
	}
	if (rootProperties > 1) codecError('An object codec can only define one root property.');
	const functions: CodecFunctions<State, Context> = {
		encode(value, context) {
			if (!value || Array.isArray(value) || typeof value !== 'object') codecError('Expected an object value.');
			const entries: string[] = [];
			for (const stateKey of keys) {
				const child = shape[stateKey];
				const encoded = child.encode(value[stateKey], context);
				if (encoded == null) continue;
				const placement = child._placement;
				if (placement.kind === 'root') entries.unshift(encodeEmbedded(child, encoded, ';='));
				else entries.push(`${placement.key ?? stateKey}=${encodeEmbedded(child, encoded, ';')}`);
			}
			return entries.join(';');
		},
		decode(payload, context) {
			if (payload == null) codecError('Missing required object value.');
			const named = new Map<string, string>();
			let root: string | null = null;
			if (payload !== '') {
				for (const entry of splitBoundary(payload, ';')) {
					const separator = findBoundary(entry, '=');
					if (separator === -1) {
						if (root != null) codecError('Duplicate root object value.');
						root = entry;
						continue;
					}
					const key = unescapeBoundary(entry.slice(0, separator), ';={}');
					if (!key) codecError('Persisted object key cannot be empty.');
					if (named.has(key)) codecError(`Duplicate object key '${key}'.`);
					named.set(key, entry.slice(separator + 1));
				}
			}

			// Parse first, then let each child claim its payload. This makes duplicate,
			// missing, and unsupported keys deterministic regardless of shape order.
			const result = new Map<string, unknown>();
			const consumed = new Set<string>();
			for (const stateKey of keys) {
				const child = shape[stateKey];
				const placement = child._placement;
				const isRoot = placement.kind === 'root';
				const key = placement.kind === 'key' ? (placement.key ?? stateKey) : undefined;
				const childPayload = isRoot ? root : named.get(key!);
				if (key && named.has(key)) consumed.add(key);
				result.set(stateKey, decodeEmbedded(child, childPayload ?? null, context, isRoot ? ';=' : ';'));
			}
			if (root != null && rootProperties === 0) codecError('Object contains an unsupported root value.');
			for (const key of named.keys()) if (!consumed.has(key)) codecError(`Unsupported object key '${key}'.`);
			return Object.fromEntries(result) as State;
		},
	};
	return new PersistenceCodec(functions, { structured: true });
}

export function variant<State, Context = unknown>(
	variants: Readonly<Record<string, EmbeddedCodec<any, Context>>>,
	select: (value: State, context: Context) => string,
): PersistenceCodec<State, Context> {
	// The tag is deliberately outside the child payload so decoding can select a
	// codec without probing several incompatible formats.
	for (const tag of Object.keys(variants)) validateKey(tag, 'Variant tag');
	return new PersistenceCodec(
		{
			encode(value, context) {
				const tag = select(value, context);
				const codec = variants[tag];
				if (!codec) codecError(`Cannot encode unknown variant '${tag}'.`);
				const encoded = codec.encode(value, context);
				if (encoded == null) codecError(`Cannot omit variant '${tag}'.`);
				return `${tag}:${encodeEmbedded(codec, encoded, '')}`;
			},
			decode(payload, context) {
				if (payload == null) codecError('Missing required variant value.');
				const separator = payload.indexOf(':');
				if (separator < 1) codecError(`Invalid variant value '${payload}'.`);
				const tag = payload.slice(0, separator);
				const codec = variants[tag];
				if (!codec) codecError(`Cannot decode unknown variant '${tag}'.`);
				return decodeEmbedded(codec, payload.slice(separator + 1), context, '') as State;
			},
		},
		{ structured: true },
	);
}

export function lazy<State, Context = unknown>(factory: () => PersistenceCodec<State, Context>): PersistenceCodec<State, Context> {
	// Resolve once and only on first use, allowing recursive codec declarations.
	let resolved: PersistenceCodec<State, Context> | undefined;
	/** Cache the recursive codec without forcing its construction during declaration. */
	const get = () => (resolved ??= factory());
	return new PersistenceCodec(
		{
			encode: (value, context) => get().encode(value, context),
			decode: (payload, context) => get().decode(payload, context),
		},
		{ structured: true },
	);
}
