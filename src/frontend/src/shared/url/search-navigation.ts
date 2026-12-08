import { watch } from 'vue';
import { isNavigationFailure, NavigationFailureType, type RouteLocationNormalized, type Router } from 'vue-router';

import type { ResultsState } from '@/pages/search/model/results/results-state';
import type { SubmittedSearchState } from '@/pages/search/model/submitted-search';

import { readSearchQuery, searchLocation, writeSearchQuery } from './search';

type SearchPage = {
	corpus: string;
	search: SubmittedSearchState;
	results: ResultsState;
	onResultsUrl: (href: string) => void;
};

/** Connect one mounted search page to browser navigation. */
export function createSearchNavigation(router: Router, { corpus, search, results, onResultsUrl }: SearchPage) {
	let committedSearch = search.current.value;
	let stopEdits: (() => void) | undefined;
	let writing: { id: number; fullPath: string } | undefined;

	async function navigate(fullPath: string, replace = false) {
		const { path, hash, query, href } = router.resolve(fullPath);
		// The same address can also arrive from Back or a saved search while a guard is pending.
		const edit = { id: Math.random(), fullPath };
		writing = edit;
		try {
			const failure = await router.push({ path, hash, query, replace, state: { searchEdit: edit.id } });
			if (writing !== edit) return;
			const current = router.currentRoute.value;
			if (!replace && isNavigationFailure(failure, NavigationFailureType.aborted | NavigationFailureType.cancelled)) read(current, true);
			if (!failure && current.fullPath === fullPath) {
				committedSearch = search.current.value;
				if (!replace && current.params.results) onResultsUrl(href);
			}
		} catch (error) {
			console.error('Failed to navigate to search results', error);
			if (writing === edit && !replace) read(router.currentRoute.value, true);
		} finally {
			if (writing === edit) writing = undefined;
		}
	}

	function read(route: RouteLocationNormalized, rollback = false) {
		stopEdits?.();
		writing = undefined;
		if (route.name !== 'search' || route.params.corpus !== corpus) {
			search.reset();
			return;
		}

		const { submitted, view, global, extras } = readSearchQuery(route.query, results.settings.pageSize);
		results.restore(global, (typeof route.params.results === 'string' && route.params.results) || null, view);
		if (!rollback || search.current.value !== committedSearch) search.replace(submitted);
		committedSearch = search.current.value;

		// Start observing after the read so opening a link preserves its original spelling.
		stopEdits = watch(
			() => {
				const view = results.selectedView?.state;
				const query = view ? writeSearchQuery({ submitted: search.current.value, global: results.settings, view, extras }) : extras;
				return router.resolve(searchLocation(corpus, results.selectedViewName, query, route.hash)).fullPath;
			},
			path => void navigate(path),
			{ flush: 'post' },
		);

		if (!rollback && global.sampleSize !== null && global.sampleSeed === null) {
			const seeded = { path: route.path, hash: route.hash, query: { ...route.query, sampleseed: results.settings.sampleSeed } };
			void navigate(router.resolve(seeded).fullPath, true);
		}
	}

	const removeGuard = router.afterEach((route, _from, failure) => {
		if (failure || (writing && route.fullPath === writing.fullPath && router.options.history.state.searchEdit === writing.id)) return;
		read(route);
	});
	read(router.currentRoute.value);

	return () => {
		removeGuard();
		stopEdits?.();
		writing = undefined;
	};
}
