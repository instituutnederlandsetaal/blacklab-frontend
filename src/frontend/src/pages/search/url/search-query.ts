import { parseQuery, type LocationQuery, type LocationQueryRaw } from 'vue-router';

import { searchFormIds } from '@/customization-api/shared/form/ids';
import { FORM_QUERY_PREFIX, FORM_SELECTOR_QUERY_KEY, formQueryCodec } from '@/features/form/model/persistence/query';
import { COLLOCATION_STRING_PARAMS } from '@/features/form/model/types/blacklab-params';
import type { ResultViewState, SharedResultSettings } from '@/pages/search/model/results/results-state';
import { samplingParameters } from '@/pages/search/model/results/search-parameters';
import type { SubmittedQuery, SubmittedSearch } from '@/pages/search/model/submitted-search';
import { isBLCollocationType } from '@/types/blacklabtypes';
import { groupDisplayModes } from '@/types/group-display-mode';

import { queryString, queryNumber } from '@/shared/url/parameters';

/** A saved search can come from another deployment. Replay the search on this router's base. */
export function readSearchLink(href: string, origin: string) {
	try {
		const url = new URL(href, origin);
		const path = url.pathname.match(/\/([^/]+)\/search\/([^/]+)\/?$/);
		if (!path || !['https:', 'http:'].includes(url.protocol)) return null;
		const corpus = decodeURIComponent(path[1]);
		const results = decodeURIComponent(path[2]);
		return { href: url.href, path: path[0] + url.search + url.hash, query: parseQuery(url.search), corpus, results };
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

function readJson(value: string | null): unknown {
	try {
		return value && JSON.parse(value);
	} catch {
		return null;
	}
}

/** Translate the v4 Simple single-word and Explore Frequency links to the standard form's persisted fields. */
function readV4Form(ui: Record<string, unknown>, params: SubmittedQuery, groupBy: string[]): LocationQuery {
	if (!params.patt || params.pattgapdata || params.colltype) return {};
	if (ui.form === 'search' && ui.patternMode === 'simple') {
		const match = /^\[([\w-]+)="([\p{L}\p{M}\p{N}_-]+)"\]$/u.exec(params.patt);
		if (match && !formQueryCodec.isReserved(match[1])) return { [FORM_SELECTOR_QUERY_KEY]: searchFormIds.searchForm('simple'), [formQueryCodec.key(match[1])]: match[2] };
	}
	if (ui.form === 'explore' && ui.exploreMode === 'frequency' && params.patt === '[]' && groupBy.length === 1) {
		const annotation = /^hit:([\w-]+)(?::s)?$/.exec(groupBy[0])?.[1] ?? /^context:([\w-]+):s:H$/.exec(groupBy[0])?.[1];
		if (annotation) return { [FORM_SELECTOR_QUERY_KEY]: searchFormIds.exploreForm('frequency'), [formQueryCodec.key('explore-frequency-annotation')]: annotation };
	}
	return {};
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
		customState: readJson(take('resultViewCustomState')),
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
	const legacy = take('interface');
	let form: LocationQuery = {};
	for (const [key, value] of Object.entries(extras)) {
		if (key.startsWith(FORM_QUERY_PREFIX) && value !== undefined) {
			form[key] = value;
			delete extras[key];
		}
	}
	let exploreMode: string | undefined;
	if (Object.keys(form).length) {
		const formId = queryString(form, FORM_SELECTOR_QUERY_KEY);
		exploreMode = (['corpora', 'frequency', 'ngram'] as const).find(mode => formId === searchFormIds.exploreForm(mode));
	} else if (legacy) {
		const ui = readJson(legacy);
		if (ui && typeof ui === 'object' && 'form' in ui) {
			form = readV4Form(ui, params, groupBy);
			if (ui.form === 'explore' && 'exploreMode' in ui && typeof ui.exploreMode === 'string') exploreMode = ui.exploreMode;
		}
	}
	return { submitted: { params, form }, view, global, extras, exploreMode };
}

export function writeSearchQuery({
	submitted,
	global,
	view,
	extras,
}: {
	submitted: SubmittedSearch | undefined;
	global: SharedResultSettings;
	view?: ResultViewState;
	extras?: LocationQueryRaw;
}): LocationQueryRaw {
	if (view && global.sampleSize !== null && global.sampleSeed === null) throw new Error('Sampling requires a seed.');
	const params = submitted?.params;
	const controls = view && {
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
	};
	const query: LocationQueryRaw = { ...extras };
	for (const [key, value] of Object.entries({ ...params, ...controls })) {
		if (value != null && value !== '') query[key] = typeof value === 'boolean' ? String(value) : value;
	}
	for (const [key, value] of Object.entries(submitted?.form ?? {})) {
		query[key] = typeof value === 'string' || value === null ? value : [...value];
	}
	return query;
}
