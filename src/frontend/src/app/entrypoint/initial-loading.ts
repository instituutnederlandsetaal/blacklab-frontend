import { watchPostEffect } from 'vue';

import type { Loadable } from '@/shared/loadable/core';

type InitialRoute = { matched: readonly unknown[]; params: { corpus?: unknown } };

export function isInitialPageReady(route: InitialRoute, context: Loadable<{ index?: unknown }>, contentReady: boolean): boolean {
	if (route.params.corpus && (context.isError() || (context.isLoaded() && !context.value.index))) return true;
	return (context.isError() || context.isLoaded()) && (contentReady || !route.matched.length);
}

export function useInitialLoading(ready: () => boolean) {
	const stop = watchPostEffect(() => {
		if (!ready()) return;
		document.getElementById('vue-root')?.removeAttribute('inert');
		document.getElementById('startup-status')?.remove();
		document.body.classList.remove('startup-pending');
		stop();
	});
}
