import { watch } from 'vue';
import { isNavigationFailure, NavigationFailureType, type RouteLocationNormalized, type RouteLocationResolved, type Router } from 'vue-router';

import type { ResultsState } from '@/pages/search/model/results/results-state';
import type { SubmittedSearch, SubmittedSearchState } from '@/pages/search/model/submitted-search';

import { readSearchQuery, writeSearchQuery } from './search-query';

/** Loading the current saved search also discards its unsent draft. */
export async function replaySearch(router: Router, resultsPath: string) {
	const searchPath = router.resolve({ name: 'search', params: { results: '' } }).path;
	const failure = await router.push(searchPath + resultsPath);
	if (!isNavigationFailure(failure, NavigationFailureType.duplicated)) return !failure;
	const current = failure.from;
	return !(await router.replace({ path: current.path, query: current.query, hash: current.hash, force: true }));
}

type SearchPage = {
	corpus: string;
	search: SubmittedSearchState;
	results: ResultsState;
	onResultsUrl: (href: string) => void;
};

// Collocation controls belong to hits even when the link opens an inactive tab.
function controlsView(selected: string | null, submitted?: SubmittedSearch) {
	return selected && submitted?.params.colltype ? 'hits' : selected;
}

/** Connect one mounted search page to browser navigation. */
export function createSearchNavigation(router: Router, { corpus, search, results, onResultsUrl }: SearchPage) {
	let stopEdits: (() => void) | undefined;
	let publishing: RouteLocationResolved | undefined;

	async function publish(to: RouteLocationResolved, replace = false) {
		publishing = to;
		try {
			const { path, hash, query } = to;
			const failure = await router.push({ path, hash, query, replace });
			if (!failure && publishing === to && !replace && to.params.results) onResultsUrl(to.href);
		} finally {
			if (publishing === to) publishing = undefined;
		}
	}

	function read(route: RouteLocationNormalized) {
		stopEdits?.();
		publishing = undefined;
		if (route.name !== 'search' || route.params.corpus !== corpus) {
			search.reset();
			return;
		}

		const { submitted, view, global, extras } = readSearchQuery(route.query, results.settings.pageSize);
		const selected = (typeof route.params.results === 'string' && route.params.results) || null;
		results.restore(global, selected, view, controlsView(selected, submitted));
		search.replace(submitted);

		// Start observing after the read so opening a link preserves its original spelling.
		stopEdits = watch(
			() => {
				const submitted = search.current.value;
				const name = controlsView(results.selectedViewName, submitted);
				const view = name ? results.view(name).state : undefined;
				const query = writeSearchQuery({ submitted, global: results.settings, view, extras });
				return router.resolve({ name: 'search', params: { corpus, results: results.selectedViewName ?? '' }, query, hash: route.hash });
			},
			(to, from) => {
				if (to.fullPath !== from.fullPath) return publish(to);
			},
			{ flush: 'post' },
		);

		if (global.sampleSize !== null && global.sampleSeed === null) {
			const seeded = { path: route.path, hash: route.hash, query: { ...route.query, sampleseed: results.settings.sampleSeed } };
			void publish(router.resolve(seeded), true);
		}
	}

	const stopNavigation = router.afterEach((route, _from, failure) => {
		if (!failure && route.fullPath !== publishing?.fullPath) read(route);
	});
	read(router.currentRoute.value);

	return () => {
		stopNavigation();
		stopEdits?.();
		publishing = undefined;
	};
}
