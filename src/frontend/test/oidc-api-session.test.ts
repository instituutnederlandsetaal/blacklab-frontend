// @vitest-environment jsdom
import { User, UserManager } from 'oidc-client-ts';
import { afterEach, expect, test, vi } from 'vitest';

import { createEndpoint } from '@/shared/api/lib/api-endpoint';
import { createLoginSystem } from '@/shared/auth/loginsystem';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test('API requests follow OIDC session changes and respect explicit credentials', async () => {
	vi.stubGlobal('WITH_CREDENTIALS', false);
	vi.spyOn(UserManager.prototype, 'querySessionStatus').mockResolvedValue(null);
	const login = await createLoginSystem({ mode: 'oidc', authority: 'https://id.example', clientId: 'frontend', metadataUrl: 'https://id.example/metadata', contextUrl: '/' });
	const endpoint = createEndpoint({
		baseUrl: '/api',
		user: login.user,
		axiosOptions: { adapter: async config => ({ data: config.headers.get('Authorization'), status: 200, statusText: 'OK', headers: {}, config }) },
	});
	for (const token of ['initial', 'renewed']) {
		await login.userManager!.events.load(new User({ access_token: token, token_type: 'Bearer', profile: { sub: 'reader', iss: 'https://id.example', aud: 'frontend', exp: 99999, iat: 0 } }));
		expect(await endpoint.get('/')).toBe('Bearer ' + token);
	}
	expect(await endpoint.get('/', {}, { headers: { authorization: 'Bearer explicit' } })).toBe('Bearer explicit');
	await login.userManager!.events.unload();
	expect(await endpoint.get('/')).toBeUndefined();
});
