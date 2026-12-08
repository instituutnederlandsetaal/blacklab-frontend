import type { Corpus } from '@/types/apptypes';

export type ArticleLinkParameters = {
	field?: string;
	searchfield?: string;
	wordstart?: number | null;
	wordend?: number | null;
	findhit?: number | null;
	patt?: string | null;
	pattgapdata?: string | null;
};

/** The contents endpoint defaults to the main field and searches the displayed field. */
export function articleFields({ field, searchfield, patt }: ArticleLinkParameters, mainField: string) {
	return {
		field: field !== mainField ? field : undefined,
		searchfield: patt && searchfield && searchfield !== (field ?? mainField) ? searchfield : undefined,
	};
}

export function articleLocation(corpus: Pick<Corpus, 'id' | 'mainAnnotatedField'>, docId: string, parameters: ArticleLinkParameters) {
	const query = { ...parameters, ...articleFields(parameters, corpus.mainAnnotatedField) };
	return {
		name: 'article',
		params: { corpus: corpus.id, docId },
		query: Object.fromEntries(Object.entries(query).filter(([, value]) => value != null && value !== '')),
	};
}
