import type { App, Ref } from 'vue';

import * as ArticleModule from '@/app/legacy-stores/article-configuration-store';
import * as TagsetModule from '@/app/legacy-stores/tagset-store';
import * as UIModule from '@/app/legacy-stores/ui-store';
import { createExternalCustomizationApi } from '@/customization-api/external/browser-api';
import type { BlackLabFrontendCustomizationApi } from '@/customization-api/external/external-api';
import type { CustomizationRegistry } from '@/customization-api/registry';
import type { CorpusContext } from '@/features/corpus/corpus-context';
import { createCorpusStoreAdapter } from '@/interop/legacy-store-adapters/corpus';
import { createFilterStoreAdapter } from '@/interop/legacy-store-adapters/filters';
import type { Corpus } from '@/types/apptypes';

type InteropWindow = Window & {
	vueApp?: App;
	vueRoot?: unknown;
	INDEX_ID?: string;
	frontend?: BlackLabFrontendCustomizationApi;
	printCustomJs?: () => void;
};

type InteropGlobal = typeof globalThis & {
	corpus?: CorpusContext;
	vuexModules?: Record<string, unknown>;
};

/** Expose the browser customization API used by corpus scripts. */
export function installCustomizationApiGlobals(registry: CustomizationRegistry) {
	(window as InteropWindow).frontend = createExternalCustomizationApi(registry);
}

/** Expose corpus configuration shared by the search and article pages. */
export function installCommonStoreGlobals(corpus: Ref<Corpus | undefined>, registry: CustomizationRegistry) {
	(globalThis as InteropGlobal).vuexModules = {
		root: ArticleModule,
		corpus: createCorpusStoreAdapter(corpus),
		ui: UIModule,
		tagset: TagsetModule,
		article: ArticleModule,
		filters: createFilterStoreAdapter(registry),
	};
	(window as InteropWindow).printCustomJs = UIModule.printCustomizations;
}

/** Expose compatibility stores supplied by the active page runtime. */
export function installLegacyStoreGlobals(modules: Record<string, unknown>) {
	const globals = globalThis as InteropGlobal;
	const previous = globals.vuexModules;
	globals.vuexModules = { ...previous, ...modules };
	return () => {
		globals.vuexModules = previous;
	};
}

/** Expose the Vue application handles retained for legacy scripts. */
export function installVueGlobals(app: App, root: unknown) {
	(window as InteropWindow).vueApp = app;
	(window as InteropWindow).vueRoot = root;
}

/** Expose the current corpus context retained for legacy scripts. */
export function installCorpusGlobal(value: CorpusContext) {
	(globalThis as InteropGlobal).corpus = value;
}

/** Expose the current index ID retained for legacy scripts. */
export function installIndexIdGlobal(value: string) {
	(window as InteropWindow).INDEX_ID = value;
}
