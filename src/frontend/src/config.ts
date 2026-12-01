import 'bootstrap';

import Vue from 'vue';
import $ from 'jquery';

import router from '@/pages/config/router';

import ConfigPageComponent from '@/pages/config/ConfigPage.vue'
import * as loginSystem from '@/utils/loginsystem';
import { showStartupError } from '@/utils/startup-error';

import { initApi } from '@/api';

import '@/global.scss';
import '@/utils/i18n';


$(document).ready(async () => {
	// we do this after render, so the user has something to look at while we're loading.
	const context = await loginSystem.awaitInit({ version: BLACKLAB_API_VERSION }); // LOGIN SYSTEM
	try {
		await initApi(context);
	} catch (error) {
		showStartupError(error);
		return;
	}

	new Vue({
		router,
		render: v => v(ConfigPageComponent)
	})
	.$mount(document.querySelector('#vue-root')!);
});
