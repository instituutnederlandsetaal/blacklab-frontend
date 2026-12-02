const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const axios = require('axios');

function loadModule(file, modules) {
	const source = fs.readFileSync(path.join(__dirname, '../src/api', file), 'utf8');
	const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
	const exports = {};
	vm.runInNewContext(compiled, {
		exports, require: id => modules[id] || {}, setTimeout,
		WITH_CREDENTIALS: false, INDEX_ID: 'test',
	});
	return exports;
}

test('BlackLab and servlet requests use the current session and honor explicit headers', async () => {
	const requests = [];
	const transport = {
		create: options => axios.create({
			...options,
			adapter: async config => {
				const authorization = Object.entries(config.headers).find(([name]) => name.toLowerCase() === 'authorization');
				requests.push([config.baseURL, authorization?.[1]]);
				return { data: { 'users[]': [] }, status: 200, statusText: 'OK', headers: {}, config };
			},
		}),
	};
	const modules = { axios: transport, qs: require('qs') };
	modules['@/api/apiutils'] = loadModule('apiutils.ts', modules);
	const { init, blacklab, frontend } = loadModule('index.ts', modules);
	let user = { access_token: 'first' };
	init('blacklab', '/blacklab', () => user);
	init('cf', '/frontend', () => user);
	await blacklab.getShares('test');
	user = { access_token: 'renewed' };
	await blacklab.getShares('test');
	await frontend.getDocumentMetadata('one');
	await blacklab.getShares('test', { headers: { authorization: 'caller' } });
	user = null;
	await blacklab.getShares('test');
	assert.deepEqual(requests, [
		['/blacklab/', 'Bearer first'], ['/blacklab/', 'Bearer renewed'], ['/frontend/', 'Bearer renewed'],
		['/blacklab/', 'caller'], ['/blacklab/', undefined],
	]);
});
