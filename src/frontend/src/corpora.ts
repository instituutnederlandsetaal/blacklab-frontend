
import Vue from 'vue';
//@ts-ignore
import VuePlausible from 'vue-plausible/lib/esm/vue-plugin.js';
import CorporaPageComponent from '@/pages/corpora/CorporaPage.vue';
import DebugComponent from '@/components/Debug.vue';

import * as loginSystem from '@/utils/loginsystem';
import { showStartupError } from '@/utils/startup-error';
import { initApi } from '@/api';
import { i18n, init as initI18n } from '@/utils/i18n';

import '@/global.scss';

if (PLAUSIBLE_DOMAIN && PLAUSIBLE_APIHOST) {
	Vue.use(VuePlausible, {
		domain: PLAUSIBLE_DOMAIN,
		trackLocalhost: true,
		apiHost: PLAUSIBLE_APIHOST,
	});
	//@ts-ignore
	Vue.$plausible.trackPageview();
}

Vue.component('Debug', DebugComponent);


$(document).ready(async () => {
	const [context] = await Promise.all([loginSystem.awaitInit({ version: BLACKLAB_API_VERSION }), initI18n()]);
	try {
		await initApi(context);
	} catch (error) {
		showStartupError(error);
		return;
	}

	// We can render before the tagset loads, the form just won't be populated from the url yet.
	(window as any).vueRoot = new Vue({
		i18n,
		render: h => h(CorporaPageComponent),
	}).$mount(document.querySelector('#vue-root')!);
});
