import { resolve } from 'node:path';

import { defineConfig } from 'rolldown';
import { dts } from 'rolldown-plugin-dts';

// Bundle the compiler's .d.ts output. Resolve frontend aliases inside that output tree.
export default defineConfig({
	input: 'tmp-types/customization-api/external/external-api.d.ts',
	resolve: { alias: { '@': resolve('tmp-types') }, extensions: ['.d.ts'] },
	external: ['vue'],
	plugins: [dts({ dtsOnly: true, tsconfig: false, generator: 'oxc' })],
	output: { file: 'dist/customization-api/index.d.ts' },
});
