import { Log, UserManager, type User } from 'oidc-client-ts';
import { shallowRef, type App, type ObjectPlugin, type Ref } from 'vue';

import type { AppUser, OidcUser } from '@/shared/auth/user';
import createAppInjection from '@/shared/vue/injection';

type Oidc = { manager: UserManager | null; user: Ref<OidcUser | null> };
type LoginSystem = {
	user: AppUser;
	canLogin: boolean;
	login(): void;
	logout(): void;
};

const [, provideLoginSystem, useLoginSystem] = createAppInjection<LoginSystem>('loginSystem');

async function restoreSession(manager: UserManager) {
	const url = new URL(window.location.href);
	if (url.searchParams.has('code') || url.searchParams.has('error')) {
		try {
			return await manager.signinCallback();
		} finally {
			for (const parameter of ['error', 'state', 'session_state', 'code', 'scope']) url.searchParams.delete(parameter);
			window.history.replaceState({}, '', url);
		}
	}
	const status = await manager.querySessionStatus({ silentRequestTimeoutInSeconds: 5 });
	if (status?.sub) return manager.signinSilent();
}

function oidcUser(user: User | null | void): OidcUser | null {
	if (!user?.profile?.sub || !user.access_token) return null;
	const { sub, preferred_username, email } = user.profile;
	return { subject: sub, displayName: preferred_username || email || sub, accessToken: user.access_token };
}

export async function restoreOidc(authority: string | null, clientId: string | null, metadataUrl: string | null, contextUrl: string): Promise<Oidc> {
	const user = shallowRef<OidcUser | null>(null);
	if (!authority || !clientId || !metadataUrl) return { manager: null, user };
	if (import.meta.env.DEV) Log.setLogger(console);
	const manager = new UserManager({
		authority,
		client_id: clientId,
		metadataUrl,
		redirect_uri: new URL(contextUrl + '/callback', window.location.origin).href,
		checkSessionIntervalInSeconds: 10,
		prompt: 'login',
		silentRequestTimeoutInSeconds: import.meta.env.DEV ? 300 : 10,
	});
	user.value = oidcUser(await restoreSession(manager).catch(() => null));
	manager.events.addUserLoaded(session => {
		user.value = oidcUser(session);
	});
	manager.events.addUserUnloaded(() => {
		user.value = null;
	});
	return { manager, user };
}

export function createLoginSystem(user: AppUser, manager: UserManager | null) {
	const login: LoginSystem & ObjectPlugin = {
		user,
		canLogin: !!manager,
		login() {
			void manager?.signinRedirect({ redirect_uri: window.location.href });
		},
		logout() {
			void manager?.signoutRedirect({ post_logout_redirect_uri: window.location.href });
		},
		install(app: App) {
			provideLoginSystem(app, login);
		},
	};
	return login;
}

export { useLoginSystem };
