import { shallowRef, watch, type Ref } from 'vue';

export type OidcUser = { subject: string; displayName: string; accessToken: string };
export type BlackLabUser = { id: string; canCreateCorpus: boolean };
export type AppUser = { oidc: Ref<OidcUser | null>; blacklab: Ref<BlackLabUser | null> };

export function appUser(oidc: Ref<OidcUser | null> = shallowRef(null), account: BlackLabUser | null = null): AppUser {
	const blacklab = shallowRef(account);
	watch(
		() => oidc.value?.subject,
		() => {
			blacklab.value = null;
		},
		{ flush: 'sync' },
	);
	return { oidc, blacklab };
}
