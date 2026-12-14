import type { RawCqlQueryFieldDefinition } from '@/features/form/fields/raw-cql-field';
import { defineFieldController } from '@/features/form/model/types/form-controllers';

import { rawCql } from '@/shared/blacklab-query/nodes';
import { scalar } from '@/shared/persistence-codec';

export const expertQueryPersistenceCodec = scalar()
	.default('')
	.omitWhen(state => !expertQueryToPattern(state));

export function expertQueryToPattern(state: string) {
	const cql = state.trim();
	return cql ? rawCql(cql) : null;
}

export const expertQueryController = defineFieldController<'raw-cql-query', RawCqlQueryFieldDefinition>({
	kind: 'raw-cql-query',
	createDefaultState: () => '',
	persistence: { key: () => 'query', codec: expertQueryPersistenceCodec },
	outputs: ['patt'],
	collect(_config, _runtime, state, emit) {
		const pattern = expertQueryToPattern(state);
		if (pattern) emit('patt', pattern);
	},
	summarize(_config, runtime, state, emit) {
		if (state.trim()) emit({ label: runtime.translate.$t(`search.expert.corpusQueryLanguage`), value: state });
	},
});
