import type { RangeFieldState } from '@/features/form/fields/generic/range-field';
import type { RangeMode } from '@/features/form/fields/generic/range-mode';
import type { TextFieldState } from '@/features/form/fields/generic/text-field';
import type { FieldPersistenceContext } from '@/features/form/model/types/form-controllers';

import { findOption, type Options } from '@/shared/options';
import { array, keyed, objectWithContext, scalar } from '@/shared/persistence-codec';

export const annotationValueCodec = keyed(scalar());

export const plainTextPersistenceCodec = scalar()
	.default('')
	.omitWhen(value => !value.trim())
	.transform<TextFieldState>({
		encode: state => state.value,
		decode: value => ({ value, caseSensitive: false }),
	});

export type OptionsContext = FieldPersistenceContext<{ options: Options }>;

export const selectionPersistenceCodec = array(scalar<OptionsContext>())
	.default([])
	.refine((values, { config }) => {
		const unknown = values.filter(value => !findOption(config.options, value));
		return unknown.length ? `Cannot restore values no longer present in the current options: ${unknown.join(', ')}.` : undefined;
	});

type RangeConfig = { mode?: RangeMode | null };

export function createBoundsCodec<Config extends RangeConfig>(usesMode: (config: Config) => boolean) {
	type Context = FieldPersistenceContext<Config>;
	return objectWithContext<Context>()({
		bounds: array(scalar(), ':')
			.refine(parts => parts.length === 1 || parts.length === 2 || 'Expected one or two range bounds.')
			.first(),
		mode: scalar<Context>()
			.mapped({ strict: 's', permissive: 'p' })
			.default('strict')
			.transform<RangeMode>({
				encode: (mode, { config }) => (usesMode(config) ? (config.mode ?? mode) : 'strict'),
				decode: (mode, { config }) => config.mode ?? mode,
			})
			.at('m'),
	})
		.default({ bounds: ['', ''], mode: 'strict' })
		.omitWhen(({ bounds }) => bounds.every(value => !value.trim()));
}

export function createRangePersistenceCodec<Config extends RangeConfig>(usesMode: (config: Config) => boolean) {
	return createBoundsCodec(usesMode)
		.refine(({ bounds }) => bounds.length === 2 || 'Expected two range bounds.')
		.transform<RangeFieldState>({
			encode: ({ low, high, mode }) => ({ bounds: [low, high], mode }),
			decode: ({ bounds: [low, high], mode }) => ({ low, high, mode }),
		});
}
