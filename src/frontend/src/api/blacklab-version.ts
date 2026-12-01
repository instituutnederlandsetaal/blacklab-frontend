import type { User } from 'oidc-client-ts';
import type { BLServer } from '@/types/blacklabtypes';
import { createEndpoint } from './apiutils';
import type { BlackLabApiVersion } from './blacklab-paths';

export interface BlackLabInitContext {
	version: BlackLabApiVersion | null;
	user: User | null;
}

export function discoverBlackLab(url: string, user: User | null = null) {
	return createEndpoint({
		baseURL: url,
		headers: user ? { Authorization: `Bearer ${user.access_token}` } : undefined,
	}).get<Pick<BLServer, 'blacklabVersion'|'user'>>('./', { outputformat: 'json' });
}

export function blackLabApiVersion(version: string): BlackLabApiVersion {
	return /^4(?:\D|$)/.test(version.trim()) ? 4 : 5;
}
