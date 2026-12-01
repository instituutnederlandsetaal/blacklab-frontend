import type * as BL from '@/types/blacklabtypes';
import type { BlackLabApiVersion } from './blacklab-paths';

// Where the API 4 payload already matches the frontend model, reuse that type.
export type ServerV4 = Omit<BL.BLServer, 'corpora'> & {
	corpora?: Record<string, BL.BLIndex>;
	indices?: Record<string, BL.BLIndex>;
};
export type ServerV5 = Omit<BL.BLServer, 'corpora'> & { corpora: Record<string, IndexV5> };
type CountV5 = { tokens: number; documents: number; docVersions?: number };
type CustomDisplayV5 = { displayName?: string; description?: string };
export type IndexV5 = Omit<BL.BLIndex, 'displayName'|'description'|'tokenCount'|'documentCount'> & {
	count: CountV5;
	custom?: CustomDisplayV5;
};

type AnnotationV5 = Omit<BL.BLAnnotation, 'description'|'displayName'|'uiType'|'values'> & {
	custom?: CustomDisplayV5 & { uiType?: string };
	terms?: Record<string, number>;
};
export type AnnotatedFieldV5 = {
	fieldName: string;
	hasContentStore: boolean;
	isAnnotatedField: boolean;
	mainAnnotation: string;
	annotations: Record<string, AnnotationV5>;
	count?: CountV5;
	custom?: CustomDisplayV5 & { displayOrder?: string[] };
	relations?: BL.BLRelationInfo;
};
type MetadataFieldV5 = Pick<BL.BLMetadataField, 'fieldName'|'type'|'analyzer'|'isAnnotatedField'> & {
	fieldValues?: Record<string, number>;
	valueListComplete?: boolean;
	custom?: Partial<Pick<BL.BLMetadataField, 'displayName'|'description'|'displayValues'|'uiType'|'unknownCondition'|'unknownValue'>>;
};
export type CorpusV5 = Pick<BL.BLIndexMetadata, 'contentViewable'|'documentFormat'|'mainAnnotatedField'|'status'|'versionInfo'|'indexProgress'> & {
	corpusName: string;
	pidField?: string;
	count: CountV5;
	annotatedFields: Record<string, AnnotatedFieldV5>;
	metadataFields: Record<string, MetadataFieldV5>;
	custom?: CustomDisplayV5 & Omit<BL.BLDocFields, 'pidField'> & {
		textDirection?: 'ltr'|'rtl';
		annotationGroups?: Record<string, { groupName: string; annotations: string[]; addRemainingAnnotations?: boolean }[]>;
		metadataFieldGroups?: { name: string; fieldNamesInGroup: string[]; addRemainingFields?: boolean }[];
	};
};
type DocInfoV5 = {
	metadata: Record<string, string[]>;
	tokenCounts: { fieldName: string; tokens: number | null }[];
	mayView: boolean;
};
export type DocumentV5 = { docPid: string; docInfo: DocInfoV5 };
type SnippetV5 = { before?: BL.BLHitSnippetPart; match: BL.BLHitSnippetPart; after?: BL.BLHitSnippetPart };
type HitInOtherFieldV5 = Omit<BL.BLHitInOtherField, keyof BL.BLHitSnippet> & SnippetV5;
export type HitV5 = HitInOtherFieldV5 & { docPid: string; otherFields?: Record<string, HitInOtherFieldV5> };
type DocV5 = Omit<BL.BLDoc, 'docInfo'|'snippets'> & { docInfo: DocInfoV5; snippets?: SnippetV5[] };

type ResultStatsV5 = {
	status: 'working'|'finished'|'incomplete (too many results, aborted)';
	hits?: number;
	documents: number;
	timeMs: number;
	stoppedBecauseTooMany?: boolean;
};
type SummaryV5 = {
	params: Omit<BL.BLSearchParameters, 'includetokencount'> & { subcorpussize?: boolean };
	pattern?: BL.BLSearchSummary['pattern'];
	results: {
		window?: { firstResult: number; requestedSize: number; actualSize: number; hasPrevious: boolean; hasNext: boolean };
		stats: {
			processed: ResultStatsV5;
			counted: ResultStatsV5;
			subcorpusSize?: BL.BLSearchSummaryTotalsHits['subcorpusSize'];
			numberOfGroups?: number;
			largestGroupSize?: number;
		};
		sample?: { seed: number; percentage: number } | { seed: number; size: number };
	};
};
export type HitsV5 =
	{ hits: HitV5[]; docInfos: Record<string, DocInfoV5>; summary: SummaryV5 } |
	{ hitGroups: BL.BLHitGroupResult[]; summary: SummaryV5 };
export type DocsV5 =
	{ docs: DocV5[]; summary: SummaryV5 } |
	{ docGroups: (Omit<BL.BLDocGroupResult, 'numberOfTokens'> & { tokens: number })[]; summary: SummaryV5 };

function normalizeIndexV5(index: IndexV5): BL.BLIndex {
	const { count, custom, ...base } = index;
	return {
		...base,
		tokenCount: count.tokens,
		documentCount: count.documents,
		docVersions: count.docVersions,
		displayName: custom?.displayName ?? '',
		description: custom?.description ?? '',
	};
}

function normalizeServerV4({ corpora, indices, ...server }: ServerV4): BL.BLServer {
	return {
		...server,
		corpora: Object.fromEntries(Object.entries({ ...corpora, ...indices }).map(([id, index]) => [
			id, { ...corpora?.[id], ...index },
		])),
	};
}

function normalizeServerV5({ corpora, ...server }: ServerV5): BL.BLServer {
	return { ...server, corpora: Object.fromEntries(Object.entries(corpora).map(([id, index]) => [id, normalizeIndexV5(index)])) };
}

function normalizeAnnotatedFieldV5(field: AnnotatedFieldV5): Extract<BL.BLAnnotatedField, { annotations: object }> {
	const { custom, count, relations, annotations, ...base } = field;
	return {
		...base,
		description: custom?.description ?? '',
		displayName: custom?.displayName || field.fieldName,
		displayOrder: custom?.displayOrder,
		hasLengthTokens: false,
		hasXmlTags: !!relations?.spans && Object.keys(relations.spans).length > 0,
		tokenCount: count?.tokens,
		documentCount: count?.documents,
		annotations: Object.fromEntries(Object.entries(annotations).map(([id, { custom: info, terms, ...annotation }]) => [
			id, {
				...annotation,
				description: info?.description ?? '',
				displayName: info?.displayName || id,
				uiType: info?.uiType ?? '',
				values: terms && Object.keys(terms),
			},
		])),
	};
}

/** Project native v5 corpus metadata onto the same model used by the v4 corpus UI. */
function normalizeCorpusV5(corpus: CorpusV5): BL.BLIndexMetadata {
	const { corpusName, pidField, count, custom, annotatedFields, metadataFields, ...base } = corpus;
	return {
		...base,
		indexName: corpusName,
		tokenCount: count.tokens,
		documentCount: count.documents,
		docVersions: count.docVersions,
		displayName: custom?.displayName || corpusName,
		description: custom?.description ?? '',
		textDirection: custom?.textDirection ?? 'ltr',
		fieldInfo: { pidField, titleField: custom?.titleField, dateField: custom?.dateField, authorField: custom?.authorField },
		annotatedFields: Object.fromEntries(Object.entries(annotatedFields).map(([id, field]) => [id, normalizeAnnotatedFieldV5(field)])),
		metadataFields: Object.fromEntries(Object.entries(metadataFields).map(([id, { custom: info, ...field }]) => [
			id, {
				...field,
				description: info?.description ?? '',
				displayName: info?.displayName || id,
				displayValues: info?.displayValues ?? {},
				fieldValues: field.fieldValues ?? {},
				uiType: info?.uiType ?? '',
				unknownCondition: info?.unknownCondition,
				unknownValue: info?.unknownValue,
				valueListComplete: field.valueListComplete ?? false,
			},
		])),
		annotationGroups: Object.fromEntries(Object.entries(custom?.annotationGroups ?? {}).map(([id, groups]) => [
			id, groups.map(group => ({ name: group.groupName, annotations: group.annotations, includeRemaining: group.addRemainingAnnotations })),
		])),
		metadataFieldGroups: (custom?.metadataFieldGroups ?? []).map(group => ({ name: group.name, fields: group.fieldNamesInGroup, includeRemaining: group.addRemainingFields })),
	};
}

function emptyContext(match: BL.BLHitSnippetPart): BL.BLHitSnippetPart {
	return { ...Object.fromEntries(Object.keys(match).map(annotation => [annotation, []])), punct: [] };
}

function completeSnippet({ match, left, right }: BL.BLHitSnippet): Required<BL.BLHitSnippet> {
	return { match, left: left ?? emptyContext(match), right: right ?? emptyContext(match) };
}

function normalizeSnippetV4(hit: BL.BLHit): BL.BLHit {
	return { ...hit, ...completeSnippet(hit) };
}

function normalizeSnippetV5<T extends SnippetV5>({ before, after, match, ...base }: T): Omit<T, keyof SnippetV5> & BL.BLHitSnippet {
	return { ...base, ...completeSnippet({ match, left: before, right: after }) };
}

function normalizeHitV5({ otherFields, ...hit }: HitV5): BL.BLHit {
	const normalized: BL.BLHit = normalizeSnippetV5(hit);
	if (otherFields) {
		normalized.otherFields = Object.fromEntries(Object.entries(otherFields).map(([id, otherHit]) => [id, normalizeSnippetV5(otherHit)]));
	}
	return normalized;
}

function normalizeDocInfoV5({ metadata, tokenCounts, mayView }: DocInfoV5, field: string | undefined): BL.BLDocInfo {
	const counts = tokenCounts.filter(count => count.tokens != null).map(({ fieldName, tokens }) => ({ fieldName, tokenCount: tokens! }));
	const lengthInTokens = (field ? counts.find(count => count.fieldName === field) : counts[0])?.tokenCount ?? 0;
	return { ...metadata, tokenCounts: counts, lengthInTokens, mayView } as BL.BLDocInfo;
}

function normalizeDocumentV5(response: DocumentV5): BL.BLDocument {
	return { ...response, docInfo: normalizeDocInfoV5(response.docInfo, undefined), docFields: {} };
}

function normalizeSummaryV5({ params, pattern, results: { window, stats, sample } }: SummaryV5) {
	const { processed, counted, subcorpusSize, numberOfGroups = 0, largestGroupSize = 0 } = stats;
	const { subcorpussize, ...searchParam } = params;
	const sampleSettings = !sample ? {} : 'percentage' in sample
		? { samplePercentage: sample.percentage, sampleSeed: sample.seed }
		: { sampleSize: sample.size, sampleSeed: sample.seed };
	return {
		actualWindowSize: window?.actualSize ?? 0,
		requestedWindowSize: window?.requestedSize ?? params.number,
		windowFirstResult: window?.firstResult ?? params.first ?? 0,
		windowHasNext: window?.hasNext ?? false,
		windowHasPrevious: window?.hasPrevious ?? false,
		countTime: counted.timeMs,
		searchTime: processed.timeMs,
		searchParam: { ...searchParam, includetokencount: subcorpussize },
		pattern,
		docFields: {},
		stillCounting: counted.status === 'working',
		stoppedCountingHits: counted.stoppedBecauseTooMany ?? counted.status === 'incomplete (too many results, aborted)',
		stoppedRetrievingHits: processed.stoppedBecauseTooMany ?? processed.status === 'incomplete (too many results, aborted)',
		numberOfHits: counted.hits ?? -1,
		numberOfHitsRetrieved: processed.hits ?? -1,
		numberOfDocs: counted.documents,
		numberOfDocsRetrieved: processed.documents,
		numberOfGroups,
		largestGroupSize,
		subcorpusSize,
		tokensInMatchingDocuments: subcorpusSize?.tokens,
		...sampleSettings,
	};
}

function normalizeHitsV5(v5: HitsV5): BL.BLHitResults | BL.BLHitGroupResults {
	const summary = normalizeSummaryV5(v5.summary);
	if ('hitGroups' in v5) return { ...v5, summary };
	const field = v5.summary.params.field || summary.pattern?.fieldName;
	return {
		...v5,
		summary,
		hits: v5.hits.map(normalizeHitV5),
		docInfos: Object.fromEntries(Object.entries(v5.docInfos).map(([pid, doc]) => [pid, normalizeDocInfoV5(doc, field)])),
	};
}

function normalizeDocsV5(v5: DocsV5): BL.BLDocResults | BL.BLDocGroupResults {
	const summary = normalizeSummaryV5(v5.summary);
	if ('docGroups' in v5) return { ...v5, summary, docGroups: v5.docGroups.map(({ tokens, ...group }) => ({ ...group, numberOfTokens: tokens })) };
	const field = v5.summary.params.field || summary.pattern?.fieldName;
	return {
		...v5,
		summary,
		docs: v5.docs.map(doc => ({ ...doc, docInfo: normalizeDocInfoV5(doc.docInfo, field), snippets: doc.snippets?.map(normalizeSnippetV5) })),
	};
}

function unchanged<T>(response: T): T {
	return response;
}

export const blacklabResponses = {
	server: { 4: normalizeServerV4, 5: normalizeServerV5 },
	index: { 4: unchanged<BL.BLIndex>, 5: normalizeIndexV5 },
	corpus: { 4: unchanged<BL.BLIndexMetadata>, 5: normalizeCorpusV5 },
	annotatedField: { 4: unchanged<BL.BLAnnotatedField>, 5: normalizeAnnotatedFieldV5 },
	document: { 4: unchanged<BL.BLDocument>, 5: normalizeDocumentV5 },
	hits: { 4: unchanged<BL.BLHitResults | BL.BLHitGroupResults>, 5: normalizeHitsV5 },
	docs: { 4: unchanged<BL.BLDocResults | BL.BLDocGroupResults>, 5: normalizeDocsV5 },
	snippet: { 4: normalizeSnippetV4, 5: normalizeHitV5 },
};

/** Request a v4 or v5 payload and convert it to the shared frontend model. */
export function readVersionedResponse<V4, V5, Result>(
	version: BlackLabApiVersion,
	request: <T>() => Promise<T>,
	normalize: { 4: (response: V4) => Result; 5: (response: V5) => Result },
): Promise<Result> {
	return version === 4 ? request<V4>().then(normalize[4]) : request<V5>().then(normalize[5]);
}
