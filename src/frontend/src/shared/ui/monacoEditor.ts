// Register services before JSON mode loads additional Monaco editor contributions.
import 'monaco-editor/editor/common/services/treeViewsDndService';
import 'monaco-editor/editor/contrib/codelens/browser/codeLensCache';
import 'monaco-editor/features/bracketMatching/register';
import 'monaco-editor/features/clipboard/register';
import 'monaco-editor/features/comment/register';
import 'monaco-editor/features/find/register';
import 'monaco-editor/features/folding/register';
import 'monaco-editor/features/hover/register';
import 'monaco-editor/features/multicursor/register';
import 'monaco-editor/features/suggest/register';
import 'monaco-editor/languages/features/json/register';
import 'monaco-editor/languages/definitions/yaml/register';

import blfSchema from '@assets/blf-schema.json';
import * as monaco from 'monaco-editor/editor';
import editorWorkerUrl from 'monaco-editor/editor/editor.worker.js?worker&url';
import jsonWorkerUrl from 'monaco-editor/languages/features/json/json.worker.js?worker&url';
import { jsonDefaults } from 'monaco-editor/languages/features/json/register';
import { configureMonacoYaml, type JSONSchema } from 'monaco-yaml';

import yamlWorkerUrl from './monacoYaml.worker?worker&url';

function createWorker(workerUrl: string): Worker {
	const url = new URL(workerUrl, window.location.href);
	if (url.origin === window.location.origin) return new Worker(url, { type: 'module' });

	// In development the frontend can be loaded by the Java server while Vite
	// serves assets from another origin. A same-origin module worker may still
	// import the Vite-hosted worker because the dev server enables CORS.
	const proxyUrl = URL.createObjectURL(new Blob([`import ${JSON.stringify(url.href)};`], { type: 'text/javascript' }));
	return new Worker(proxyUrl, { type: 'module' });
}

const monacoEnvironment: monaco.Environment = {
	getWorker(_moduleId, label) {
		switch (label) {
			case 'editorWorkerService':
				return createWorker(editorWorkerUrl);
			case 'json':
				return createWorker(jsonWorkerUrl);
			case 'yaml':
				return createWorker(yamlWorkerUrl);
			default:
				throw new Error(`Unsupported Monaco worker: ${label}`);
		}
	},
};
window.MonacoEnvironment = monacoEnvironment;

const schema = blfSchema as unknown as JSONSchema;
const schemaUri = 'inmemory://blacklab/schemas/blf-schema.json';

configureMonacoYaml(
	{
		...monaco,
		editor: {
			...monaco.editor,
			createWebWorker<T extends object>(options: unknown) {
				const { createData } = options as { createData: unknown };
				const worker = createWorker(yamlWorkerUrl);
				worker.postMessage(null);
				worker.postMessage(createData);
				return monaco.editor.createWebWorker<T>({ worker });
			},
		},
	},
	{
		schemas: [
			{
				fileMatch: ['**/*.blf.yaml'],
				schema,
				uri: schemaUri,
			},
		],
	},
);

jsonDefaults.setDiagnosticsOptions({
	allowComments: true,
	schemas: [
		{
			fileMatch: ['**/*.blf.json'],
			schema,
			uri: schemaUri,
		},
	],
});

export default monaco;
