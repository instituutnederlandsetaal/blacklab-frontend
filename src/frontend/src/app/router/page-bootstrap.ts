import { readonly, ref, type App, type Ref } from 'vue';

import { type PageMeta } from '@/app/router/page-meta';

import createAppInjection from '@/shared/vue/injection';

type PageBootstrap = {
	changePage(page: PageMeta, samePageInstance: boolean): void;
	markScriptsReady(): void;
	markContentReady(): void;
	/** Page bootstrap permits configured scripts to mount. */
	scriptsReady: Ref<boolean>;
	contentReady: Ref<boolean>;
	page: Ref<PageMeta | null>;
};

const [_key, providePageBootstrap, usePageBootstrap] = createAppInjection<PageBootstrap>('page-bootstrap');

function createPageBootstrapContext() {
	const scriptsReady = ref(false);
	const contentReady = ref(false);
	const page = ref<PageMeta | null>(null);

	const context: PageBootstrap = {
		changePage(newPage, samePageInstance) {
			page.value = newPage;
			scriptsReady.value = (samePageInstance && scriptsReady.value) || newPage.customScriptTiming !== 'after-page-bootstrap';
			contentReady.value = samePageInstance && contentReady.value;
		},
		markScriptsReady() {
			scriptsReady.value = true;
			contentReady.value = true;
		},
		markContentReady() {
			contentReady.value = true;
		},
		scriptsReady: readonly(scriptsReady),
		contentReady: readonly(contentReady),
		page: readonly(page),
	};

	return {
		...context,
		install(app: App) {
			providePageBootstrap(app, context);
		},
	};
}

export { createPageBootstrapContext, usePageBootstrap, type PageBootstrap };
