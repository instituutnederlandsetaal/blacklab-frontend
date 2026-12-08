import { watch } from 'vue';
import { isNavigationFailure, NavigationFailureType, type RouteLocationNormalized, type Router } from 'vue-router';

import type { ResultsState } from '@/pages/search/model/results/results-state';
import type { SubmittedSearchState } from '@/pages/search/model/submitted-search';
import { readSearchQuery, writeSearchQuery } from '@/pages/search/url/search-query';

import { stableStringify } from '@/shared/utils/stable-stringify';

/** Loading the current saved search also discards its unsent draft. */
export async function replaySearch(router: Router, path: string) {
	const failure = await router.push(path);
	if (!isNavigationFailure(failure, NavigationFailureType.duplicated) || router.currentRoute.value !== failure.from) return !failure;
	const current = failure.from;
	return !(await router.replace({ path: current.path, query: current.query, hash: current.hash, force: true }));
}

type SearchPage = {
	corpus: string;
	search: SubmittedSearchState;
	results: ResultsState;
	onResultsUrl: (href: string) => void;
};

/** Connect one mounted search page to browser navigation. */
export function createSearchNavigation(router: Router, { corpus, search, results, onResultsUrl }: SearchPage) {
	let stopEdits: (() => void) | undefined;
	let writing: { id: number; fullPath: string; href: string; replace: boolean } | undefined;

	async function navigate(fullPath: string, replace = false) {
		const { path, hash, query, href } = router.resolve(fullPath);
		// The same address can also arrive from Back or a saved search while a guard is pending.
		const edit = { id: Math.random(), fullPath, href, replace };
		writing = edit;
		try {
			const failure = await router.push({ path, hash, query, replace, state: { blfSearchEdit: edit.id } });
			if (writing === edit && !replace && isNavigationFailure(failure, NavigationFailureType.aborted | NavigationFailureType.cancelled)) read(router.currentRoute.value, true);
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
		if (!rollback || stableStringify(search.current.value) !== stableStringify(submitted)) search.replace(submitted);

		// Start observing after the read so opening a link preserves its original spelling.
		stopEdits = watch(
			() => {
				const view = results.selectedView?.state;
				const query = writeSearchQuery({ submitted: search.current.value, global: results.settings, view, extras });
				return router.resolve({ name: 'search', params: { corpus, results: results.selectedViewName ?? '' }, query, hash: route.hash }).fullPath;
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
		if (failure) return;
		const edit = writing;
		if (edit && route.fullPath === edit.fullPath && router.options.history.state.blfSearchEdit === edit.id) {
			writing = undefined;
			if (!edit.replace && route.params.results) onResultsUrl(edit.href);
		} else {
			read(route);
		}
	});
	read(router.currentRoute.value);

	return () => {
		removeGuard();
		stopEdits?.();
		writing = undefined;
	};
}
