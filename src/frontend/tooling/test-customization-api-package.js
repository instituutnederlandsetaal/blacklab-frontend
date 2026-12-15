import { execFileSync, execSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import './write-customization-api-package.js';

// Install the release tarball outside the frontend so only Vue can satisfy its imports.
const cwd = await mkdtemp(join(tmpdir(), 'blacklab-frontend-customization-api-'));
const npm = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args, '--offline', '--ignore-scripts', '--silent'], { cwd, encoding: 'utf8' });
try {
	await writeFile(join(cwd, 'package.json'), '{"private":true,"type":"module"}\n');
	const tarball = npm('pack', resolve('dist/customization-api')).trim();
	npm('install', join(cwd, tarball), resolve('node_modules/vue'), '--install-links=false', '--no-audit', '--no-fund');

	const config = JSON.parse(await readFile('tooling/customization-api/tsconfig.json', 'utf8'));
	await writeFile(join(cwd, 'tsconfig.json'), JSON.stringify(config));
	for (const file of config.files) {
		const source = await readFile(join('tooling/customization-api', file), 'utf8');
		const consumer = source
			.replace('reference path="../../dist/customization-api/index.d.ts"', 'reference types="@instituutnederlandsetaal/blacklab-frontend-customization-api"')
			.replaceAll('../../dist/customization-api/index.d.ts', '@instituutnederlandsetaal/blacklab-frontend-customization-api');
		await writeFile(join(cwd, file), consumer);
	}
	execSync('tsc -p tsconfig.json', { cwd, stdio: 'inherit' });
} finally {
	await rm(cwd, { recursive: true, force: true });
}
