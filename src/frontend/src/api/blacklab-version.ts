import type { User } from 'oidc-client-ts';
import type { BLServer } from '@/types/blacklabtypes';
import { createEndpoint } from './apiutils';
import type { BlackLabApiVersion } from './blacklab-paths';

export function configuredBlackLabVersion(): BlackLabApiVersion | undefined {
	const version = window.BLACKLAB_API_VERSION;
	return version === 4 || version === 5 ? version : undefined;
}

// The username and API version can both come from the same root response when the Java backend could not provide a version.
let guestServerInfo: Promise<Pick<BLServer, 'blacklabVersion'|'user'>> | undefined;
export function discoverBlackLab(url: string, user: User | null = null) {
	const load = () => createEndpoint({
		baseURL: url.replace(/\/*$/, '/'),
		headers: user ? { Authorization: `Bearer ${user.access_token}` } : undefined,
	}).get<Pick<BLServer, 'blacklabVersion'|'user'>>('./', { outputformat: 'json' });
	if (user) return load();
	return guestServerInfo ??= load().catch(error => {
		guestServerInfo = undefined;
		throw error;
	});
}

export function blackLabApiVersion(version: string): BlackLabApiVersion {
	if (!version) throw new Error('BlackLab server did not report its implementation version');
	return /^4(?:\D|$)/.test(version.trim()) ? 4 : 5;
}
