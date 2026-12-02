const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const axios = require('axios');
const { buildSync } = require('esbuild');

// Load the browser API with its real transport, independent of the Vue stores.
const bundle = buildSync({
	absWorkingDir: path.join(__dirname, '..'),
	entryPoints: ['src/api/index.ts'],
	platform: 'node',
	format: 'cjs',
	bundle: true,
	write: false,
	external: ['axios', 'qs', '@/utils', '@/utils/*'],
}).outputFiles[0].text;

function loadApi(respond) {
	const transport = axios.create({
		adapter: async config => ({ data: respond(config), status: 200, statusText: 'OK', headers: {}, config }),
	});
	const module = { exports: {} };
	vm.runInNewContext(bundle, {
		module, console, setTimeout, WITH_CREDENTIALS: false,
		BLS_URL: '/blacklab/', CONTEXT_URL: '/frontend', INDEX_ID: 'test',
		require: id => id === 'axios' ? transport : id.startsWith('@/utils') ? {} : require(id),
	});
	return module.exports;
}

for (const version of [4, 5]) {
	const sharing = `/blacklab/${version === 5 ? 'corpora/' : ''}test/sharing/?api=${version}`;

	test(`BlackLab ${version} discovery uses the server release even when its default API differs`, async () => {
		const requests = [];
		const { initApi, blacklab } = loadApi(config => {
			requests.push(axios.getUri(config));
			if (config.url === './') {
				return { blacklabVersion: version === 4 ? '4.1.1' : '5.0.0', apiVersion: version === 4 ? '5.0' : '4.0' };
			}
			return { 'users[]': [] };
		});
		await initApi({ version: null, user: null });
		await blacklab.getShares('test');
		assert.deepEqual(requests, ['/blacklab/./?outputformat=json', sharing]);
	});
}
