// @vitest-environment jsdom
import { createMockHttp } from '@test/mocks/http';
import { User, UserManager } from 'oidc-client-ts';
import { afterEach, expect, test, vi } from 'vitest';

import { createBlackLabApi, discoverBlackLab } from '@/shared/api/blacklabApi';
import { createEndpoint } from '@/shared/api/endpoint';
import { restoreOidc } from '@/shared/auth/loginsystem';
import { appUser } from '@/shared/auth/user';
import { ApiError } from '@/shared/http/error';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

test('an anonymous user can sign in only when OIDC is configured', async () => {
	const disabled = await restoreOidc(null, null, null, '/');
	expect(disabled.manager).toBeNull();
	expect(disabled.user.value).toBeNull();

	vi.spyOn(UserManager.prototype, 'querySessionStatus').mockResolvedValue(null);
	const configured = await restoreOidc('https://id.example', 'frontend', 'https://id.example/metadata', '/');
	expect(configured.manager).toBeInstanceOf(UserManager);
	expect(configured.user.value).toBeNull();
});

test('API requests follow OIDC session changes and respect explicit credentials', async () => {
	vi.stubGlobal('WITH_CREDENTIALS', false);
	const profile = { sub: 'reader', preferred_username: 'Alex', iss: 'https://id.example', aud: 'frontend', exp: 99999, iat: 0 };
	const status = vi.spyOn(UserManager.prototype, 'querySessionStatus').mockResolvedValue({ session_state: 'active', sub: profile.sub });
	vi.spyOn(UserManager.prototype, 'signinSilent').mockResolvedValue(new User({ access_token: 'initial', token_type: 'Bearer', profile }));
	const oidc = await restoreOidc('https://id.example', 'frontend', 'https://id.example/metadata', '/');
	const { events } = status.mock.contexts[0] as UserManager;
	const http = createMockHttp();
	const settings = { baseUrl: '/blacklab', axiosOptions: { adapter: http.adapter } };
	const pending = discoverBlackLab(settings, '5', oidc.user);
	const discovery = await http.nextRequest();
	expect(discovery.config.headers?.Authorization).toBe('Bearer initial');
	const serverUser = { id: 'alice', loggedIn: true, canCreateIndex: true };
	discovery.respond({ user: serverUser, supportedInputFormats: {} });
	const { user: account, blacklabVersion } = await pending;
	const user = appUser(oidc.user, account);
	const blacklab = createBlackLabApi({ ...settings, blacklabVersion, user });
	const endpoint = createEndpoint({
		baseUrl: '/api',
		user: user.oidc,
		axiosOptions: { adapter: async config => ({ data: config.headers.get('Authorization'), status: 200, statusText: 'OK', headers: {}, config }) },
	});

	await events.load(new User({ access_token: 'renewed', token_type: 'Bearer', profile }));
	expect(user.oidc.value).toEqual({ subject: 'reader', displayName: 'Alex', accessToken: 'renewed' });
	expect(user.blacklab.value).toEqual({ id: 'alice', canCreateCorpus: true });
	expect(await endpoint.get('/')).toBe('Bearer renewed');
	expect(await endpoint.get('/', {}, { headers: { authorization: 'Bearer explicit' } })).toBe('Bearer explicit');

	const corpora = blacklab.getCorpora();
	const request = await http.nextRequest();
	await events.unload();
	request.respond({ blacklabVersion: '5', corpora: {}, user: serverUser });
	await expect(corpora).rejects.toBe(ApiError.CANCELLED);
	expect(await endpoint.get('/')).toBeUndefined();
	expect(user.oidc.value).toBeNull();
	expect(user.blacklab.value).toBeNull();
});
