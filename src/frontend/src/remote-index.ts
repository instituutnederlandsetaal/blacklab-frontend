import Vue from 'vue';
import $ from 'jquery';

import RemoteIndexPageComponent from '@/pages/remote-index/RemoteIndexPage.vue';
import * as loginSystem from '@/utils/loginsystem';
import {init as initApi} from '@/api';

import '@/global.scss';
import {i18n} from '@/utils/i18n';


$(document).ready(async () => {
	const getUser = await loginSystem.awaitInit();
	initApi('blacklab', BLS_URL, getUser);
	initApi('cf', CONTEXT_URL, getUser);

	new Vue({
		i18n,
		render: v => v(RemoteIndexPageComponent)
	})
	.$mount(document.querySelector('#vue-root')!);
});
