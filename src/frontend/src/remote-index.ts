import Vue from 'vue';
import $ from 'jquery';

import RemoteIndexPageComponent from '@/pages/remote-index/RemoteIndexPage.vue';
import * as loginSystem from '@/utils/loginsystem';
import { showStartupError } from '@/utils/startup-error';
import { initApi } from '@/api';

import '@/global.scss';
import {i18n} from '@/utils/i18n';


$(document).ready(async () => {
	const context = await loginSystem.awaitInit({ version: BLACKLAB_API_VERSION });
	try {
		await initApi(context);
	} catch (error) {
		showStartupError(error);
		return;
	}

	new Vue({
		i18n,
		render: v => v(RemoteIndexPageComponent)
	})
	.$mount(document.querySelector('#vue-root')!);
});
