import { computed, type FunctionPlugin } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';

import { provideCorpusId } from '@/app/router/corpus-id-injection';
import type { PageBootstrap } from '@/app/router/page-bootstrap';
import type { PageMeta } from '@/app/router/page-meta';

import CorpusRouteLayout from '@/pages/corpus/CorpusRouteLayout.vue';

function getRouteParamString(value: unknown): string | null {
	const raw = Array.isArray(value) ? value[0] : value;
	return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

// make sure we always have a route meta object
declare module 'vue-router' {
	interface RouteMeta extends PageMeta {}
}

const infoPage = () => import('@/pages/info/InfoPage.vue');

function createBlfRouter(pageBootstrap: PageBootstrap) {
	const router = createRouter({
		history: createWebHistory(CONTEXT_URL),
		routes: [
			{
				name: 'corpora',
				path: '/',
				meta: { name: 'corpora', getTitle: () => 'Corpora' },
				component: () => import('@/pages/corpora/CorporaPage.vue'),
			},
			{
				name: 'global-page',
				path: '/pages/:pageName',
				meta: { name: 'pages', customScriptTiming: 'after-page-bootstrap' },
				component: infoPage,
				props: true,
			},
			{
				name: 'global-help',
				path: '/help',
				alias: '/pages/help',
				meta: { name: 'help', getTitle: (displayName: string) => displayName + ' Help', customScriptTiming: 'after-page-bootstrap' },
				component: infoPage,
				props: { pageName: 'help' },
			},
			{
				name: 'global-about',
				path: '/about',
				alias: '/pages/about',
				meta: { name: 'about', getTitle: () => 'About', customScriptTiming: 'after-page-bootstrap' },
				component: infoPage,
				props: { pageName: 'about' },
			},
			{
				path: '/configwizard',
				meta: { name: 'configwizard' },
				component: () => import('@/pages/config/entrypoint').then(pages => pages.ConfigPage),
				children: [
					{
						name: 'global-configwizard',
						path: '',
						component: () => import('@/pages/config/entrypoint').then(pages => pages.CorpusPicker),
					},
				],
			},
			{
				name: 'corpus',
				path: '/:corpus',
				redirect: r => ({ name: 'search', params: { corpus: r.params.corpus } }),
				component: CorpusRouteLayout,
				children: [
					{
						name: 'search',
						path: 'search/:results?',
						meta: { name: 'search', getTitle: (displayName: string) => `${displayName} Search`, customScriptTiming: 'after-page-bootstrap' },
						component: () => import('@/pages/search/entrypoint').then(feature => feature.SearchPage),
					},
					{
						name: 'article',
						path: 'docs/:docId',
						meta: { name: 'article', getTitle: (displayName: string) => `${displayName} Article`, customScriptTiming: 'after-page-bootstrap' },
						component: () => import('@/pages/article/entrypoint').then(feature => feature.ArticlePage),
					},
					{
						name: 'page',
						path: 'pages/:pageName',
						meta: { name: 'pages', customScriptTiming: 'after-page-bootstrap' },
						component: infoPage,
						props: route => ({ pageName: route.params.pageName, corpusId: route.params.corpus }),
					},
					{
						name: 'about',
						path: 'about',
						alias: 'pages/about',
						meta: { name: 'about', getTitle: (displayName: string) => `About ${displayName}`, customScriptTiming: 'after-page-bootstrap' },
						component: infoPage,
						props: route => ({ pageName: 'about', corpusId: route.params.corpus }),
					},
					{
						name: 'help',
						path: 'help',
						alias: 'pages/help',
						meta: { name: 'help', getTitle: (displayName: string) => `${displayName} Help`, customScriptTiming: 'after-page-bootstrap' },
						component: infoPage,
						props: route => ({ pageName: 'help', corpusId: route.params.corpus }),
					},

					{
						name: 'configwizard',
						path: 'configwizard',
						meta: { name: 'configwizard' },
						component: () => import('@/pages/config/entrypoint').then(pages => pages.CorpusConfig),
						redirect: to => ({ name: 'tagset builder', params: { corpus: to.params.corpus } }),
						children: [
							{
								path: 'pos',
								name: 'tagset builder',
								component: () => import('@/pages/config/entrypoint').then(pages => pages.POS),
							},
							{
								path: 'interface',
								name: 'interface',
								component: () => import('@/pages/config/entrypoint').then(pages => pages.Interface),
							},
						],
					},
				],
			},
		],
	});

	router.beforeResolve((to, from) => {
		const samePage = to.name === from.name && to.params.pageName === from.params.pageName && getRouteParamString(to.params.corpus) === getRouteParamString(from.params.corpus);
		pageBootstrap.changePage(to.meta, samePage);
	});

	const corpusId = computed(() => router.currentRoute.value.params.corpus as string | undefined);
	return {
		router,
		corpusId,

		install: (app => {
			app.use(router);
			provideCorpusId(app, corpusId);
		}) satisfies FunctionPlugin,
	};
}

export { createBlfRouter };
