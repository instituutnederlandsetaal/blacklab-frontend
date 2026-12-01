import * as qs from 'qs';

export type BlackLabApiVersion = 4 | 5;

export function createBlackLabPaths(version: BlackLabApiVersion, baseUrl: string) {
	const segment = encodeURIComponent;
	const corpus = (id: string) => `${version === 5 ? 'corpora/' : ''}${segment(id)}/`;
	const document = (id: string, pid: string) => `${corpus(id)}docs/${segment(pid)}`;
	return {
		// Keep the trailing slash to avoid a servlet-container redirect without CORS headers.
		root: () => './',
		index: corpus,
		indexStatus: (id: string) => `${corpus(id)}status/`,
		field: (id: string, field: string) => `${corpus(id)}fields/${segment(field)}/`,
		relations: (id: string) => `${corpus(id)}relations/`,
		shares: (id: string) => `${corpus(id)}sharing/`,
		formats: () => 'input-formats/',
		formatContent: (id: string) => `input-formats/${segment(id)}/`,
		formatXslt: (id: string) => `input-formats/${segment(id)}/xslt`,
		docInfo: document,
		documentContentsUrl: (id: string, pid: string, params: { wordstart?: number; wordend?: number; field?: string }) =>
			`${baseUrl}${document(id, pid)}/contents?${qs.stringify({ api: version, ...params })}`,
		hits: (id: string) => `${corpus(id)}hits/`,
		hitsCsv: (id: string) => `${corpus(id)}hits-csv/`,
		docs: (id: string) => `${corpus(id)}docs/`,
		docsCsv: (id: string) => `${corpus(id)}docs-csv/`,
		snippet: (id: string, pid: string) => `${document(id, pid)}/snippet/`,
		parsePattern: (id: string) => `${corpus(id)}parse-pattern/`,
		termFrequencies: (id: string) => `${corpus(id)}termfreq/`,
		autocompleteAnnotation: (id: string, field: string, annotation: string) => `${corpus(id)}autocomplete/${segment(field)}/${segment(annotation)}/`,
		autocompleteMetadata: (id: string, field: string) => `${corpus(id)}autocomplete/${segment(field)}/`,
	};
}
