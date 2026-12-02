import type { User } from 'oidc-client-ts';
import { Log, UserManager } from 'oidc-client-ts';
import { computed, ref, shallowRef, type App, type ObjectPlugin, type Ref } from 'vue';

import type { BLFormats, BLServer } from '@/types/blacklabtypes';

import { createEndpoint } from '@/shared/api/lib/api-endpoint';
import createAppInjection from '@/shared/vue/injection';

export type OidcLoginSystemConfig = {
	mode: 'oidc';
	authority: string;
	clientId: string;
	metadataUrl: string;
	contextUrl: string;
};

type BlackLabLoginSystemConfig = {
	mode: 'blacklab';
	blacklabBaseUrl: string;
	knownVersion: '4' | '5' | null;
};

export type LoginSystemConfig = OidcLoginSystemConfig | BlackLabLoginSystemConfig;

type LoginSystem = {
	userManager: UserManager | null;
	user: Ref<User | null>;
	username: string | null;
	/** The BlackLab implementation version, if we've contacted the server during user negotiation */
	blacklabVersion: string | null;
	login(): void;
	logout(): void;
};

const [_loginSystemInjectionKey, provideLoginSystem, useLoginSystem] = createAppInjection<LoginSystem>('loginSystem');

function createUserManager(config: OidcLoginSystemConfig): UserManager {
	return new UserManager({
		checkSessionIntervalInSeconds: 10,
		prompt: 'login',
		redirect_uri: new URL(config.contextUrl + '/callback', window.location.origin).href,
		// prevent hitting timeouts while debugging. Don't set this ridiculously high, or the system breaks and timeout hits instantly.
		silentRequestTimeoutInSeconds: import.meta.env.MODE === 'development' ? 300 : 10,
		authority: config.authority,
		client_id: config.clientId,
		metadataUrl: config.metadataUrl,
	});
}

async function completeOidcLogin(userManager: UserManager): Promise<User | null> {
	const url = new URL(window.location.href);
	let user: User | null | void = null;

	if (url.searchParams.has('code') || url.searchParams.has('error')) {
		// seems we're in a callback
		try {
			user = await userManager.signinCallback();
		} catch {}
		// place back the url without the callback info
		for (const parameter of ['error', 'state', 'session_state', 'code', 'scope']) url.searchParams.delete(parameter);
		window.history.replaceState({}, '', url);
	} else {
		// check if we're already logged in
		try {
			const status = await userManager.querySessionStatus({
				// otherwise, we get a hang if the server isn't responding.
				// this can happen for example when the Client isn't whitelisted for the current domain
				// in that case the iframe will fail to load and the promise will never resolve.
				silentRequestTimeoutInSeconds: 5,
			});
			if (status?.sub) {
				// we're logged in, get the user object
				try {
					user = await userManager.signinSilent();
				} catch {}
			}
		} catch {
			// not logged in.
		}
	}

	return user ?? null;
}

async function getBlackLabLoginData(config: BlackLabLoginSystemConfig) {
	const endpoint = createEndpoint({ baseUrl: config.blacklabBaseUrl, user: null });
	const username = ref<string | null>(null);

	// We have a version; use the input-formats endpoint to get the username without waiting for all corpora to be loaded
	if (config.knownVersion) {
		void endpoint
			.get<BLFormats>('input-formats/', { outputformat: 'json', api: config.knownVersion })
			.then(data => username.value = data.user.id ?? null)
			.catch(error => console.error('Failed to get username from BlackLab', error));
		return { username, blacklabVersion: null };
	}

	// We don't have the version; query the server-info (root) endpoint to get the username + version in one go.
	// Also return the version so the rest of the app can reuse it and doesn't need to perform a duplicate (potentially slow!) request.
	const data = await endpoint.get<BLServer>('./', { outputformat: 'json' });
	username.value = data.user.id ?? null;
	return { username, blacklabVersion: data.blacklabVersion };
}

export async function createLoginSystem(config: LoginSystemConfig) {
	if (import.meta.env.MODE === 'development') Log.setLogger(console);

	const userManager = config.mode === 'oidc' ? createUserManager(config) : null;
	const user = shallowRef(userManager ? await completeOidcLogin(userManager) : null);
	userManager?.events.addUserLoaded(renewed => {
		user.value = renewed;
	});
	userManager?.events.addUserUnloaded(() => {
		user.value = null;
	});
	const blacklabLogin = config.mode === 'blacklab' ? await getBlackLabLoginData(config) : null;
	const username = blacklabLogin?.username ?? computed(() => user.value?.profile.preferred_username || user.value?.profile.email || user.value?.profile.sub || null);

	const context: LoginSystem & ObjectPlugin = {
		userManager,
		user,
		get username() {
			return username.value;
		},
		blacklabVersion: blacklabLogin?.blacklabVersion ?? null,
		login() {
			void userManager?.signinRedirect({ redirect_uri: window.location.href });
		},
		logout() {
			void userManager?.signoutRedirect({ post_logout_redirect_uri: window.location.href });
		},
		install(app: App) {
			provideLoginSystem(app, context);
		},
	};
	return context;
}

export { useLoginSystem };
