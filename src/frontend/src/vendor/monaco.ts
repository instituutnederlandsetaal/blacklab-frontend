import * as monaco from 'monaco-editor/editor';
import {jsonDefaults} from 'monaco-editor/languages/features/json/register';
import {configureMonacoYaml, type SchemasSettings} from 'monaco-yaml';
import 'monaco-editor/features/bracketMatching/register';
import 'monaco-editor/features/caretOperations/register';
import 'monaco-editor/features/clipboard/register';
import 'monaco-editor/features/comment/register';
import 'monaco-editor/features/find/register';
import 'monaco-editor/features/folding/register';
import 'monaco-editor/features/fontZoom/register';
import 'monaco-editor/features/hover/register';
import 'monaco-editor/features/inPlaceReplace/register';
import 'monaco-editor/features/multicursor/register';
import 'monaco-editor/features/rename/register';
import 'monaco-editor/features/suggest/register';
import 'monaco-editor/languages/definitions/yaml/register';
import blfSchema from '../assets/blf-schema.json';

window.MonacoEnvironment = {
	getWorker(_moduleId, label) {
		return label === 'json'
			? new Worker(new URL(/* webpackChunkName: "monaco-json-worker" */ 'monaco-editor/languages/features/json/json.worker.js', import.meta.url), {type: 'module'})
			: new Worker(new URL(/* webpackChunkName: "monaco-editor-worker" */ 'monaco-editor/editor/editor.worker.js', import.meta.url), {type: 'module'});
	},
};

const schemaUri = new URL('../assets/blf-schema.json', import.meta.url).href;

configureMonacoYaml({
	...monaco,
	editor: {
		...monaco.editor,
		// monaco-yaml still passes initialization data through Monaco's old worker API.
		createWebWorker<T extends object>(options: unknown) {
			const {createData} = options as {createData: unknown};
			const worker = new Worker(new URL(/* webpackChunkName: "monaco-yaml-worker" */ 'monaco-yaml/yaml.worker', import.meta.url), {type: 'module'});
			worker.postMessage(null); // The first message installs the worker's initialization handler.
			worker.postMessage(createData);
			return monaco.editor.createWebWorker<T>({worker});
		},
	},
}, {
	enableSchemaRequest: false,
	schemas: [{
		uri: schemaUri,
		fileMatch: ['*.blf.yaml'],
		// TypeScript widens the generated JSON's schema keywords to string.
		schema: blfSchema as unknown as SchemasSettings['schema'],
	}],
});

jsonDefaults.setDiagnosticsOptions({
	validate: true,
	schemas: [{uri: schemaUri, fileMatch: ['*.blf.json'], schema: blfSchema}],
	allowComments: true,
});

export default monaco;
