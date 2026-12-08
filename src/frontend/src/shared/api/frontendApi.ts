import axios, { type AxiosRequestConfig } from 'axios';

import { type CFPageConfig, type Tagset } from '@/types/apptypes';

import { createEndpoint, type EndpointSettings } from '@/shared/api/endpoint';
import type { DocumentContentsParameters, FrontendApi } from '@/shared/api/types';
import type { ApiError } from '@/shared/http/error';

const frontendPaths = {
	config: (indexId: string | null) => (indexId ? `${indexId}/api/config` : `api/config`),
	tagset: (indexId: string) => `${indexId}/static/tagset.json`,
	documentMetadata: (indexId: string, pid: string) => `${encodeURIComponent(indexId)}/api/docs/${encodeURIComponent(pid)}`,
	documentContent: (indexId: string, pid: string) => frontendPaths.documentMetadata(indexId, pid) + '/contents',

	page: (name: string, indexId?: string) => `${indexId ? encodeURIComponent(indexId) + '/' : ''}api/pages/${encodeURIComponent(name)}`,
};

/**
 * API for blacklab-frontend's own webservice
 */
export const createFrontendApi = (settings: EndpointSettings): FrontendApi => {
	const endpoint = createEndpoint(settings);
	return {
		getConfig: (indexId: string | null, requestParameters?: AxiosRequestConfig) => endpoint.getCancelable<CFPageConfig>(frontendPaths.config(indexId), undefined, requestParameters),

		/** Get transformed document contents */
		getDocumentContents: ({ indexId, docId, ...params }: DocumentContentsParameters, requestParameters?: AxiosRequestConfig) =>
			endpoint.getCancelable<string>(frontendPaths.documentContent(indexId, docId), params, requestParameters),

		/** Get transformed document metadata */
		getDocumentMetadata: (indexId: string, pid: string, requestParameters?: AxiosRequestConfig) =>
			endpoint.getCancelable<string>(frontendPaths.documentMetadata(indexId, pid), undefined, requestParameters),

		getPage: (name: string, indexId?: string, requestParameters?: AxiosRequestConfig) => endpoint.getCancelable<string>(frontendPaths.page(name, indexId), undefined, requestParameters),
		getTagset: (indexId: string, requestParameters?: AxiosRequestConfig) =>
			endpoint
				.getCancelable<Tagset | undefined>(frontendPaths.tagset(indexId), undefined, {
					...requestParameters,
					// Remove comment-lines in the returned json. (that's not strictly allowed by JSON, but we chose to support it)
					transformResponse: [(r: string) => r.replace(/\/\/.*[\r\n]+/g, ''), ...[axios.defaults.transformResponse].flat().filter(t => t != null)],
				})
				.catch((e: ApiError) => {
					// tagset isn't required, so if not found return undefined.
					if (e.httpCode === 404) return undefined;
					throw e;
				}),
	};
};
