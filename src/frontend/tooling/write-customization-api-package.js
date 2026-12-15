import { writeFile } from 'node:fs/promises';

import frontend from '../package.json' with { type: 'json' };

// Only releases and the isolated consumer test need an npm package.
const manifest = {
	name: '@instituutnederlandsetaal/blacklab-frontend-customization-api',
	version: frontend.version,
	description: 'Type definitions for BlackLab Frontend corpus customization scripts',
	types: 'index.d.ts',
	peerDependencies: { vue: frontend.dependencies.vue },
	files: ['index.d.ts'],
	license: frontend.license,
	repository: 'https://github.com/instituutnederlandsetaal/blacklab-frontend',
};

await writeFile(new URL('../dist/customization-api/package.json', import.meta.url), JSON.stringify(manifest, null, 2) + '\n');
