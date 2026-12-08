import { computed, watchEffect, type Ref } from 'vue';

import { useCorpusId } from '@/app/router/corpus-id-injection';
import { usePageBootstrap } from '@/app/router/page-bootstrap';
import { useCorpusContextLoader } from '@/features/corpus/corpus-context';
import { useCustomCss, useCustomJs, useFavicon, useTitle } from '@/interop/page-customization';
import { installIndexIdGlobal } from '@/interop/window-globals';

import createAppInjection from '@/shared/vue/injection';

export const [customizationsReadyKey, , useCustomizationsReady] = createAppInjection<Readonly<Ref<boolean>>>('customizations-ready');

export function usePageCustomizations() {
	const context = useCorpusContextLoader();
	const pageBootstrap = usePageBootstrap();

	const indexId = useCorpusId();
	const pageName = computed(() => pageBootstrap.page.value?.name ?? '');
	const displayName = computed(() => {
		if (!context.isLoaded()) return '';
		const config = context.value.config;
		const corpus = context.value.index;
		return config.displayName || corpus?.displayName || indexId.value || 'Blacklab Frontend';
	});

	// Set this one up first, so the variable is guaranteed to be set before dependent custom js is executed.
	watchEffect(() => installIndexIdGlobal(indexId.value || ''));

	useTitle(computed(() => pageBootstrap.page.value?.getTitle?.(displayName.value) ?? displayName.value));

	useCustomCss(
		computed(() => {
			const css = context.value?.config.customCss ?? {};
			return [...(css[''] ?? []), ...(pageName.value ? (css[pageName.value] ?? []) : [])].sort((left, right) => left.index - right.index);
		}),
	);

	const customScriptsReady = useCustomJs(
		computed(() => {
			if (!pageBootstrap.scriptsReady.value) return [];
			const js = context.value?.config.customJs ?? {};
			return [...(js[''] ?? []), ...(pageName.value ? (js[pageName.value] ?? []) : [])].sort((left, right) => left.index - right.index);
		}),
	);

	useFavicon(
		computed(() => {
			const path = context.value?.config.faviconDir;
			return path ? `${path}/favicon.ico` : '';
		}),
		{
			rel: 'icon',
		},
	);
	return computed(() => pageBootstrap.scriptsReady.value && customScriptsReady.value);
}
