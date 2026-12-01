import axios, {Canceler, AxiosRequestConfig} from 'axios';
import * as qs from 'qs';

import {createEndpoint} from '@/api/apiutils';
import {normalizeIndex, normalizeFormat, normalizeIndexBase} from '@/utils/blacklabutils';
import {cachedRequest} from '@/utils/apiCache';
import {createBlackLabPaths, type BlackLabApiVersion} from './blacklab-paths';
import {blackLabApiVersion, discoverBlackLab, type BlackLabInitContext} from './blacklab-version';
import { blacklabResponses, readVersionedResponse } from './blacklab-responses';
import type { ServerV4, ServerV5, IndexV5, CorpusV5, AnnotatedFieldV5, DocumentV5, HitsV5, DocsV5, HitV5 } from './blacklab-responses';

import * as BLTypes from '@/types/blacklabtypes';
import { ApiError, NormalizedIndex, NormalizedIndexBase } from '@/types/apptypes';
import { Glossing } from '@/store/search/form/glossStore';
import { AtomicQuery, LexiconEntry } from '@/store/search/form/conceptStore';
import { isHitParams, uniq } from '@/utils';
import { User } from 'oidc-client-ts';

/** How many values to return per attribute when requesting /relations */
const RELATIONS_LIMITVALUES = 1000;

type API = ReturnType<typeof createEndpoint>;

/** Let the endpoint own its request configuration; the cache adds only cache-specific options. */
function endpointRequest<T>(endpoint: API, url: string, overrides: AxiosRequestConfig = {}) {
	return (cacheConfig: AxiosRequestConfig) => endpoint.request<T>({
		...overrides,
		...cacheConfig,
		url,
		headers: {
			...(overrides.headers || {}),
			...(cacheConfig.headers || {})
		}
	});
}

const endpoints = {

	// Communicates with the BlackLab Server instance
	blacklab: null as any as API,

	// Communicates with the frontend's own Java backend (which in turn can communicate with BLS)
	cf: null as any as API,

	//
	gloss: null as any as API,

	//
	concept: null as any as API,
};

/** Initialize an endpoint. In a function because urls might be set asynchronously (such as from customjs). */
function initEndpoint(which: 'blacklab', url: string, user: User|null, version: BlackLabApiVersion): void;
function initEndpoint(which: 'cf' | 'gloss' | 'concept', url: string, user: User|null): void;
function initEndpoint(which: keyof typeof endpoints, url: string, user: User|null, version?: BlackLabApiVersion) {
	if (endpoints[which]) throw new Error(`Endpoint ${which} already initialized`);
	const headers = {};
	if (user) {
		// Authorization header must be re-created on each request, as the token might have changed
		// So wrap in a getter
		Object.defineProperty(headers, 'Authorization', {
			get() { return `Bearer ${user.access_token}`; },
			enumerable: true,
		});
	}

	endpoints[which] = createEndpoint({
		baseURL: url,
		paramsSerializer: { serialize: params => qs.stringify(params) },
		headers,
		params: version ? { api: version } : undefined,
	});
}

export function initCustomApi(which: 'gloss' | 'concept', url: string, user: User|null) {
	initEndpoint(which, `${url}/`, user);
}

let blacklabVersion: BlackLabApiVersion;
export let blacklabPaths: ReturnType<typeof createBlackLabPaths>;

export async function initApi({ user, version }: BlackLabInitContext) {
	try {
		blacklabVersion = version ?? blackLabApiVersion((await discoverBlackLab(BLS_URL, user)).blacklabVersion);
	} catch (error) {
		console.error('BlackLab API version discovery failed', error);
		const httpCode = error instanceof ApiError ? error.httpCode : undefined;
		throw new ApiError('BlackLab version discovery failed', 'Unable to determine the BlackLab API version.', '', httpCode);
	}
	blacklabPaths = createBlackLabPaths(blacklabVersion, BLS_URL);
	initEndpoint('blacklab', BLS_URL, user, blacklabVersion);
	initEndpoint('cf', `${CONTEXT_URL}/`, user);
}

function searchParameters(params: BLTypes.BLSearchParameters) {
	if (blacklabVersion === 4) return params;
	const { includetokencount, ...rest } = params;
	return { ...rest, subcorpussize: includetokencount ?? (params.group && !params.viewgroup ? true : undefined) };
}

export const frontendPaths = {
	currentCorpus: () => `${CONTEXT_URL}/${INDEX_ID}/search`,
	/** Get the URL for displaying the document/article in the Frontend, with various highlighting and pagination params. */
	documentPage: (p: {
		pid: string;
		/** CQL Query to use to highlight hits */
		patt?: string;
		/** Pattgapdata to go with query */
		pattgapdata?: string;
		/** HACK: make the backend figure out which page to display based on the start index of the hit -- see ArticlePagination.vue/PaginationInfo.java */
		findhit?: number;
		/** Field on which the cql query is run. if searchfield differs from field (parallel corpus) */
		searchField?: string;
		/** Field for which to show the document contents (important when this is a parallel corpus, as there are multiple "copies" of the same document then, e.g. an English and Dutch version) */
		fieldName?: string;
	}) => {
		const url = new URL(`${CONTEXT_URL}/${INDEX_ID}/docs/${encodeURIComponent(p.pid)}`, window.location.origin);

		if (p.patt) url.searchParams.append('query', p.patt); // TODO support patt, like the regular search page.
		if (p.pattgapdata) url.searchParams.append('pattgapdata', p.pattgapdata);
		if (p.findhit !== undefined) url.searchParams.append('findhit', p.findhit.toString());
		if (p.searchField) url.searchParams.append('searchfield', p.searchField);
		if (p.fieldName) url.searchParams.append('field', p.fieldName);
		return url.toString();
	},

	// The following paths are only for use with the api endpoint (they don't contain the context url - the endpoint will add it)
	indexInfo: () => `${INDEX_ID}/api/info`,
	documentContents: (pid: string) => `${INDEX_ID}/api/docs/${encodeURIComponent(pid)}/contents`,
	documentMetadata: (pid: string) => `${INDEX_ID}/api/docs/${encodeURIComponent(pid)}`,
}

/**
 * Blacklab api
 */
export const blacklab = {
	getServerInfo: (requestParameters?: AxiosRequestConfig) => readVersionedResponse<ServerV4, ServerV5, BLTypes.BLServer>(
		blacklabVersion,
		<T>() => endpoints.blacklab.get<T>(blacklabPaths.root(), blacklabVersion === 5 ? { custom: true } : undefined, requestParameters),
		blacklabResponses.server
	),

	getUser: (requestParameters?: AxiosRequestConfig) => endpoints.blacklab
		.get<Pick<BLTypes.BLFormats, 'user'>>(blacklabVersion === 5 ? blacklabPaths.formats() : blacklabPaths.root(), undefined, requestParameters)
		.then(r => r.user),

	getCorpora: (requestParameters?: AxiosRequestConfig) => blacklab.getServerInfo(requestParameters)
		.then(r => Object.entries(r.corpora).map(([id, c]) => normalizeIndexBase(c, id))),

	getCorpusStatus: (id: string, requestParameters?: AxiosRequestConfig) => readVersionedResponse<BLTypes.BLIndex, IndexV5, BLTypes.BLIndex>(
		blacklabVersion,
		<T>() => endpoints.blacklab.get<T>(blacklabPaths.indexStatus(id), blacklabVersion === 5 ? { custom: true } : undefined, requestParameters),
		blacklabResponses.index
	).then(index => normalizeIndexBase(index, id)),

	getCorpus: (id: string, requestParameters?: AxiosRequestConfig) => {
		const url = blacklabPaths.index(id) + (blacklabVersion === 5 ? '?custom=true&listvalues=*' : '');
		return Promise.all([
			readVersionedResponse<BLTypes.BLIndexMetadata, CorpusV5, BLTypes.BLIndexMetadata>(
				blacklabVersion,
				<T>() => cachedRequest(`blacklab-index-${id}`, endpointRequest<T>(endpoints.blacklab, url, requestParameters)),
				blacklabResponses.corpus
			),
			blacklab.getRelations(id, requestParameters)
		]).then(([index, relations]) => normalizeIndex(index, relations));
	},

	getAnnotatedField: (corpusId: string, fieldName: string, requestParameters?: AxiosRequestConfig) => readVersionedResponse<BLTypes.BLAnnotatedField, AnnotatedFieldV5, BLTypes.BLAnnotatedField>(
		blacklabVersion,
		<T>() => endpoints.blacklab.get<T>(blacklabPaths.field(corpusId, fieldName), blacklabVersion === 5 ? { custom: true } : undefined, requestParameters),
		blacklabResponses.annotatedField
	),

	getShares: (id: string, requestParameters?: AxiosRequestConfig) => endpoints.blacklab
		.get<{'users[]': BLTypes.BLShareInfo}>(blacklabPaths.shares(id), undefined, requestParameters)
		.then(r => r['users[]']),

	getFormats: (requestParameters?: AxiosRequestConfig) => endpoints.blacklab
		.get<BLTypes.BLFormats>(blacklabPaths.formats(), undefined, requestParameters)
		.then(r => Object.entries(r.supportedInputFormats))
		.then(r => r.map(([id, format]) => normalizeFormat(id, format))),

	getFormatContent: (id: string, requestParameters?: AxiosRequestConfig) => endpoints.blacklab
		.get<BLTypes.BLFormatContent>(blacklabPaths.formatContent(id), undefined, requestParameters),

	getFormatXslt: (id: string, requestParameters?: AxiosRequestConfig) => endpoints.blacklab
		.get<string>(blacklabPaths.formatXslt(id), { outputformat: 'xml' }, requestParameters),

	postShares: (id: string, users: BLTypes.BLShareInfo, requestParameters?: AxiosRequestConfig) => endpoints.blacklab
		.post<BLTypes.BLResponse>(blacklabPaths.shares(id),
			// Need to manually set content-type due to long-standing axios bug
			// https://github.com/axios/axios/issues/362
			qs.stringify({users: users.map(u => u.trim()).filter(u => u.length)}, {arrayFormat: 'brackets'}),
			{
				...requestParameters,
				headers: {
					...(requestParameters || {}).headers,
					'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
				}
			}
		),

	postFormat: (name: string, contents: string, requestParameters?: AxiosRequestConfig) => {
		const data = new FormData();
		data.append('data', new File([contents], name, {type: 'text/plain'}), name);
		return endpoints.blacklab.post<BLTypes.BLResponse>(blacklabPaths.formats(), data, requestParameters);
	},

	postCorpus: (id: string, displayName: string, format: string, requestParameters?: AxiosRequestConfig) => endpoints.blacklab
		.post(blacklabPaths.root(),
			qs.stringify({name: id, display: displayName, format}),
			{
				...requestParameters,
				headers: {
					...(requestParameters || {}).headers,
					'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
				}
			}
		),

	postDocuments: (
		indexId: string,
		docs: File[],
		meta?: File[]|null,
		onProgress?: (percentage: number) => any,
		requestParameters?: AxiosRequestConfig
	) => {
		const formData = new FormData();
		for (let i = 0; i < (docs ? docs.length : 0); ++i) {
			formData.append('data', docs[i], docs[i].name);
		}
		for (let i = 0; i < (meta ? meta.length : 0); ++i) {
			formData.append('linkeddata', meta![i], meta![i].name);
		}

		const cancelToken = axios.CancelToken.source();
		return {
			request: endpoints.blacklab.post<BLTypes.BLResponse>(blacklabPaths.docs(indexId), formData, {
				...requestParameters,
				headers: {
					...(requestParameters || {}).headers,
					'Content-Type': 'multipart/form-data',
				},
				onUploadProgress: ({ loaded, total }) => {
					if (onProgress && total) {
						onProgress(loaded / total * 100);
					}
				},
				cancelToken: cancelToken.token
			}),
			cancel: cancelToken.cancel
		};
	},

	deleteFormat: (id: string) => endpoints.blacklab
		.delete<BLTypes.BLResponse>(blacklabPaths.formatContent(id)),

	deleteCorpus: (id: string) => endpoints.blacklab
		.delete<BLTypes.BLResponse>(blacklabPaths.index(id)),

	getDocumentInfo: (indexId: string, documentId: string, params: { query?: string; } = {}, requestParameters?: AxiosRequestConfig) => readVersionedResponse<BLTypes.BLDocument, DocumentV5, BLTypes.BLDocument>(
		blacklabVersion,
		<T>() => endpoints.blacklab.getOrPost<T>(blacklabPaths.docInfo(indexId, documentId), params, requestParameters),
		blacklabResponses.document
	),

	getRelations: (indexId: string, requestParameters?: AxiosRequestConfig) => cachedRequest(
		`blacklab-relations-${indexId}`,
		endpointRequest<BLTypes.BLRelationInfo>(endpoints.blacklab, blacklabPaths.relations(indexId) + `?limitvalues=${RELATIONS_LIMITVALUES}`, requestParameters)
	),

	getParsePattern: (indexId: string, pattern: string, requestParameters?: AxiosRequestConfig) => {
		let request: Promise<{ parsed: { bcql: string, json: any } }>;
		if (!indexId) {
			request = Promise.reject(new ApiError('Error', 'No index specified.', 'Internal error', undefined));
		} else if (!pattern) {
			request = Promise.reject(new ApiError('Info', 'Cannot parse without pattern.', 'No results', undefined));
		} else {
			request = endpoints.blacklab.getOrPost(blacklabPaths.parsePattern(indexId), { patt: pattern }, { ...requestParameters });
		}
		return request;
	},

	getHits: <T extends BLTypes.BLHitResults|BLTypes.BLHitGroupResults = BLTypes.BLHitResults|BLTypes.BLHitGroupResults>(indexId: string, params: BLTypes.BLSearchParameters, requestParameters?: AxiosRequestConfig) => {
		const {token: cancelToken, cancel} = axios.CancelToken.source();

		let request: Promise<T>;
		if (!indexId) {
			request = Promise.reject(new ApiError('Error', 'No index specified.', 'Internal error', undefined));
		} else if (!isHitParams(params)) {
			request = Promise.reject(new ApiError('Info', 'Cannot get hits without pattern.', 'No results', undefined));
		} else {
			request = readVersionedResponse<
				BLTypes.BLHitResults | BLTypes.BLHitGroupResults,
				HitsV5,
				BLTypes.BLHitResults | BLTypes.BLHitGroupResults
			>(
				blacklabVersion,
				<Response>() => endpoints.blacklab.getOrPost<Response>(blacklabPaths.hits(indexId), searchParameters(params), { ...requestParameters, cancelToken }),
				blacklabResponses.hits
			).then(results => results as T);
		}

		return {
			request,
			cancel
		};
	},

	getHitsCsv: (indexId: string, params: BLTypes.BLSearchParameters, requestParameters?: AxiosRequestConfig) => {
		const {token: cancelToken, cancel} = axios.CancelToken.source();
		const csvParams = Object.assign({}, params, {
			number: undefined,
			first: undefined,
			outputformat: 'csv'
		});

		let request: Promise<Blob>;
		if (!indexId) {
			request = Promise.reject(new ApiError('Error', 'No index specified.', 'Internal error', undefined));
		} else if (!isHitParams(params)) {
			request = Promise.reject(new ApiError('Info', 'Cannot get hits without pattern.', 'No results', undefined));
		} else {
			request = endpoints.blacklab.getOrPost(blacklabPaths.hitsCsv(indexId), searchParameters(csvParams), {
				...requestParameters,
				headers: {
					...(requestParameters || {}).headers,
					Accept: 'text/csv'
				},
				responseType: 'blob',
				transformResponse: (data: any) => new Blob([data], {type: 'text/plain;charset=utf-8' }),
				cancelToken,
			});
		}

		return {
			request,
			cancel
		};
	},

	getDocsCsv(indexId: string, params: BLTypes.BLSearchParameters, requestParameters?: AxiosRequestConfig) {
		const {token: cancelToken, cancel} = axios.CancelToken.source();
		const csvParams = Object.assign({}, params, {
			number: undefined,
			first: undefined,
			outputformat: 'csv'
		});

		let request: Promise<Blob>;
		if (!indexId) {
			request = Promise.reject(new ApiError('Error', 'No index specified', 'Internal error', undefined));
		} else {
			request = endpoints.blacklab.getOrPost<Blob>(blacklabPaths.docsCsv(indexId), searchParameters(csvParams), {
				...requestParameters,
				headers: {
					...(requestParameters || {}).headers,
					Accept: 'text/csv'
				},
				responseType: 'blob',
				transformResponse: (data: any) => new Blob([data], {type: 'text/plain;charset=utf-8' }),
				cancelToken,
			});
		}

		return {
			request,
			cancel
		};
	},

	getDocs: <T extends BLTypes.BLDocResults|BLTypes.BLDocGroupResults = BLTypes.BLDocResults|BLTypes.BLDocGroupResults> (indexId: string, params: BLTypes.BLSearchParameters, requestParameters?: AxiosRequestConfig) => {
		const {token: cancelToken, cancel} = axios.CancelToken.source();

		let request: Promise<T>;
		if (!indexId) {
			request = Promise.reject(new ApiError('Error', 'No index specified', 'Internal error', undefined));
		} else {
			request = readVersionedResponse<
				BLTypes.BLDocResults | BLTypes.BLDocGroupResults,
				DocsV5,
				BLTypes.BLDocResults | BLTypes.BLDocGroupResults
			>(
				blacklabVersion,
				<Response>() => endpoints.blacklab.getOrPost<Response>(blacklabPaths.docs(indexId), searchParameters(params), { ...requestParameters, cancelToken }),
				blacklabResponses.docs
			).then(results => results as T);
		}

		return {
			request,
			cancel
		};
	},

	/**
	 *
	 * @param indexId the index
	 * @param docId the document
	 * @param field the annotatedField to get the snippet from (for parallel documents/corpora which have multiple versions of the same document). If undefined, BlackLab will return the default field.
	 * @param hitstart
	 * @param hitend
	 * @param context either a number (n words before and after, or a "span" type relation (ui.search.shared.within.elements in the store))
	 * @param requestParameters
	 * @returns
	 */
	getSnippet: (indexId: string, docId: string, field: string|undefined, hitstart: number, hitend: number, context?: string|number, requestParameters?: AxiosRequestConfig) => readVersionedResponse<BLTypes.BLHit, HitV5, BLTypes.BLHit>(
		blacklabVersion,
		<T>() => endpoints.blacklab.getOrPost<T>(blacklabPaths.snippet(indexId, docId), { hitstart, hitend, context, field }, requestParameters),
		blacklabResponses.snippet
	),

	getTermFrequencies: (indexId: string, annotationId: string, values?: string[], filter?: string, number = 20, requestParameters?: AxiosRequestConfig) => {
		return endpoints.blacklab.getOrPost<BLTypes.BLTermOccurances>(blacklabPaths.termFrequencies(indexId), {
			annotation: annotationId,
			filter,
			terms: values && values.length ? values.join(',') : undefined,
			number
		}, requestParameters);
	},

	getTermAutocomplete: (indexId: string, annotatedFieldId: string, annotationId: string, prefix: string, requestParameters?: AxiosRequestConfig) =>
		endpoints.blacklab.getOrPost<string[]>(blacklabPaths.autocompleteAnnotation(indexId, annotatedFieldId, annotationId), { term: prefix }, requestParameters),

	getMetadataAutocomplete: (indexId: string, fieldId: string, prefix: string, requestParameters?: AxiosRequestConfig) =>
		endpoints.blacklab.get<string[]>(blacklabPaths.autocompleteMetadata(indexId, fieldId), { term: prefix }, requestParameters),
};

const customAutocompleteEndpoint = createEndpoint({});

/** Fetch suggestions from a URL supplied by a custom metadata filter. */
export function getAutocompleteFromUrl(url: string, prefix: string) {
	return customAutocompleteEndpoint.get<string[]>(url, { term: prefix });
}

/**
 * API for blacklab-frontend's own webservice
 */
export const frontend = {
	getCorpus: () => readVersionedResponse<BLTypes.BLIndexMetadata, CorpusV5, BLTypes.BLIndexMetadata>(
		blacklabVersion,
		<T>() => cachedRequest(`corpus-info-${INDEX_ID}`, endpointRequest<T>(endpoints.cf, frontendPaths.indexInfo())),
		blacklabResponses.corpus
	),

	getDocumentContents: (pid: string, params: {
		patt?: string,
		pattgapdata?: string,
		wordstart?: number,
		wordend?: number,
	}) => endpoints.cf
		.get<string>(frontendPaths.documentContents(pid), params),

	getDocumentMetadata: (pid: string) => endpoints.cf
		.get<string>(frontendPaths.documentMetadata(pid)),
}

export const glossPaths = {
	root: () => './',
	glosses: () => `GlossStore` // NOTE: no trailing slash!
}

export const glossApi = {
	getCql: (instance: string, corpus: string, query: string) => endpoints.gloss
		.get<''|Glossing[]>(glossPaths.glosses(), {instance,corpus,query})
		.then(glossings => !glossings ? '' : glossings
			.filter(g => g.hit_first_word_id?.length > 3)
			.map(g => {
				if (g.hit_first_word_id !== g.hit_last_word_id)
					return `([_xmlid='${g.hit_first_word_id}'][]*[_xmlid='${g.hit_last_word_id}'])`;
				else
					return `([_xmlid='${g.hit_first_word_id}'])`
			})
			.join("| ")
		),
	storeGlosses: (instance: string, glossings: Glossing[]) => endpoints.gloss
		.post(glossPaths.glosses(), qs.stringify({
			instance,
			glossings: JSON.stringify(glossings)
		})),
	getGlosses: (instance: string, corpus: string, hitIds: string[]) => endpoints.gloss
		.get<Glossing[]>(glossPaths.glosses(), {instance,corpus,hitIds: JSON.stringify(hitIds)}),

}

/** API of the concept implementation is a bit weird. Everything happens through query parameters mostly. */
export const conceptPaths = {
	api: () => `api`,
	cql: () => `BlackPaRank`,
}

export const conceptApi = {
	/** Data contains duplicates currently. */
	getMainFields: (instance: string, corpus: string) => endpoints.concept
		.get<{data: LexiconEntry[]}>(conceptPaths.api(), {
			instance,
			query: `query Quine { lexicon(corpus : "${corpus}") { field } }`
		}),
	addConceptOrTermToDatabase: (
		instance: string,
		corpus: string,
		field: string,
		concept: string,
		/** When omitted, only the concept is added to the database. */
		term?: string
	) => endpoints.concept.get(conceptPaths.api(), {
		instance,
		insertTerm: term
			? { corpus, field, concept, term }
			: { corpus, field, concept }
	}),
	getConcepts: (
		instance: string,
		field: string,
		prefix?: string
	) => endpoints.concept.get<{data: {data: Array<{cluster: string}>}}>(conceptPaths.api(), {
		instance,
		query: `query Quine { lexicon (${prefix ? `cluster: "/^${prefix}/",` : ''} field: "${field}") { field, cluster, term } }`
	}).then(r => uniq(r.data.data.map(x => x.cluster))),
	getTerms: (
		instance: string,
		field: string,
		concept: string,
		/** Optionally, return a list only with those terms starting with the prefix. All terms returned otherwise. */
		prefix?: string
	) => endpoints.concept.get<{data: {data: Array<{term: string}>}}>(conceptPaths.api(), {
		instance,
		query: `query Quine { lexicon (${prefix ? `term: "/^${prefix}/",` : ''} field: "${field}", cluster: "${concept}") { field, cluster, term } }`
	}).then(r => uniq(r.data.data.map(x => x.term))),
	translate_query_to_cql: (
		blacklabBackendEndpoint: string,
		corpus: string,
		element: string,
		queries: Record<string, AtomicQuery[]>,
	): Promise<{pattern: string}> => endpoints.concept
		.get<{pattern: string}>(conceptPaths.cql(), {
			server: blacklabBackendEndpoint,
			corpus,
			action: 'info',
			query: JSON.stringify({
				element,
				strict: true,
				filter: '',
				queries
			})
		}, {
			headers: {
				Accept: 'application/json'
			},
		}),
}

export {Canceler, ApiError};
