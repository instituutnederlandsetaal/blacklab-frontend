import { parseQuery, type LocationQuery, type LocationQueryRaw } from 'vue-router';

import { FORM_QUERY_PREFIX } from '@/features/form/model/persistence/query';
import { COLLOCATION_STRING_PARAMS } from '@/features/form/model/types/blacklab-params';
import type { ResultViewState, SharedResultSettings } from '@/pages/search/model/results/results-state';
import { samplingParameters } from '@/pages/search/model/results/search-parameters';
import type { SubmittedQuery, SubmittedSearch } from '@/pages/search/model/submitted-search';
import { isBLCollocationType } from '@/types/blacklabtypes';
import { groupDisplayModes } from '@/types/group-display-mode';

import { queryString, queryNumber } from './parameters';

export function searchLocation(corpus: string, results: string | null, query: LocationQueryRaw = {}, hash = '') {
	return { name: 'search', params: { corpus, results: results ?? '' }, query, hash };
}

/** A saved search can come from another deployment. Replay the search on this router's base. */
export function readSearchLink(href: string, origin: string) {
	try {
		const url = new URL(href, origin);
		const path = url.pathname.match(/\/([^/]+)\/search\/([^/]+)\/?$/);
		if (!path || !['https:', 'http:'].includes(url.protocol)) return null;
		const results = decodeURIComponent(path[2]);
		return { href: url.href, path: path[0] + url.search + url.hash, query: parseQuery(url.search), results };
	} catch {
		return null;
	}
}

function collocationContext(value: string) {
	const sides = value.trim().split(':');
	if (sides.length > 2 || sides.some(side => !/^\d+$/.test(side) || !Number.isSafeInteger(Number(side)))) return null;
	return sides.length === 1 ? Number(sides[0]) : sides.map(Number).join(':');
}

function integer(value: number | null, minimum = 0) {
	return value !== null && Number.isSafeInteger(value) && value >= minimum ? value : null;
}

function readDisplayState(value: string | null): unknown {
	try {
		return value && JSON.parse(value);
	} catch {
		return null;
	}
}

export function readSearchQuery(query: Partial<LocationQuery>, pageSize: number) {
	const extras = { ...query };
	// Consume every owned key, including disabled controls, so only extension parameters survive a new search.
	function take(...keys: string[]) {
		const value = queryString(extras, ...keys);
		for (const key of keys) delete extras[key];
		return value;
	}
	function takeNumber(key: string) {
		const value = queryNumber(extras, key);
		delete extras[key];
		return value;
	}

	const params: SubmittedQuery = {};
	const aliases: Record<string, string[]> = { patt: ['query'], searchfield: ['searchField', 'field'] };
	for (const key of [...COLLOCATION_STRING_PARAMS, 'pattgapdata'] as const) {
		const value = take(key, ...(aliases[key] ?? []));
		if (value !== null) params[key] = value;
	}
	for (const key of ['withspans', 'sensitive'] as const) {
		const value = take(key);
		if (value === 'true' || value === 'false') params[key] = value === 'true';
	}
	const colltype = take('colltype');
	const context = take('context');
	const collocations = isBLCollocationType(colltype);
	if (collocations) {
		params.colltype = colltype;
		if (context !== null) params.context = collocationContext(context);
	}

	const group = take('group');
	const groupBy =
		!collocations && group
			? group
					.split(',')
					.map(value => value.trim())
					.filter(Boolean)
			: [];
	const groupId = take('viewgroup');
	const viewGroup = groupBy.length || collocations ? groupId : null;
	const scorer = take('scorertype');
	const sort = take('sort');
	const displayMode = take('groupDisplayMode');
	const first = integer(takeNumber('first')) ?? 0;
	const size = integer(takeNumber('number'), 1) ?? pageSize;
	// The range sent to BlackLab rounds up to the nearest complete page.
	const validRange = first <= Math.floor(Number.MAX_SAFE_INTEGER / pageSize) * pageSize - size;
	const view: ResultViewState = {
		groupBy,
		viewGroup,
		collocationScorer: collocations && scorer ? scorer : 'coll-dice',
		sort: sort ?? (collocations && !viewGroup ? 'score' : null),
		groupDisplayMode: groupDisplayModes.find(mode => mode === displayMode) ?? null,
		customState: readDisplayState(take('resultViewCustomState')),
		first: validRange ? first : 0,
		number: validRange ? size : pageSize,
	};
	const count = integer(takeNumber('samplenum'));
	const percentage = takeNumber('sample');
	const global: SharedResultSettings = {
		context: collocations ? null : integer(queryNumber(query, 'context')),
		sampleMode: count === null ? 'percentage' : 'count',
		sampleSize: count ?? (percentage !== null && percentage >= 0 && percentage <= 100 ? percentage : null),
		sampleSeed: integer(takeNumber('sampleseed'), Number.MIN_SAFE_INTEGER),
	};
	const form: LocationQuery = {};
	delete extras.interface;
	for (const [key, value] of Object.entries(extras)) {
		if (key.startsWith(FORM_QUERY_PREFIX) && value !== undefined) {
			form[key] = value;
			delete extras[key];
		}
	}
	return { submitted: { params, form }, view, global, extras };
}

export function writeSearchQuery({
	submitted,
	global,
	view,
	extras,
}: {
	submitted: SubmittedSearch | undefined;
	global: SharedResultSettings;
	view: ResultViewState;
	extras?: LocationQueryRaw;
}): LocationQueryRaw {
	if (global.sampleSize !== null && global.sampleSeed === null) throw new Error('Sampling requires a seed.');
	const params = submitted?.params;
	const query: LocationQueryRaw = { ...extras };
	for (const [key, value] of Object.entries({
		...params,
		first: view.first,
		number: view.number,
		group: params?.colltype ? undefined : view.groupBy.join(','),
		sort: view.sort,
		viewgroup: view.viewGroup,
		context: params?.colltype ? params.context : global.context,
		scorertype: params?.colltype ? view.collocationScorer : undefined,
		...samplingParameters(global),
		resultViewCustomState: view.customState != null ? JSON.stringify(view.customState) : undefined,
		groupDisplayMode: view.groupDisplayMode,
	})) {
		if (value != null && value !== '') query[key] = typeof value === 'boolean' ? String(value) : value;
	}
	for (const [key, value] of Object.entries(submitted?.form ?? {})) {
		query[key] = typeof value === 'string' || value === null ? value : [...value];
	}
	return query;
}
