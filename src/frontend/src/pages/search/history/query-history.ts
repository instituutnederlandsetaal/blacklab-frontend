import { shallowRef } from 'vue';

import { defaults } from '@/pages/search/model/results/results-state';
import { readSearchLink, readSearchQuery } from '@/pages/search/url/search-query';
import type { Corpus } from '@/types/apptypes';

import { debugLog } from '@/shared/debug/debug';
import { stableStringify } from '@/shared/utils/stable-stringify';
import createAppInjection from '@/shared/vue/injection';

type HistoryEntryInput = { url: string; timestamp?: number; displayValues?: { pattern: string; filters: string } };
export type HistoryEntry = Required<HistoryEntryInput> & {
	identity: string;
	resultsPath: string;
	viewedResults: string;
	groupBy: string[];
	collocation: boolean;
	hasGapValues: boolean;
};
const version = 12;

type LocalStorageState = {
	indexLastModified: string;
	version: number;
	history: HistoryEntryInput[];
};

function createEntry({ url, displayValues, timestamp = Date.now() }: HistoryEntryInput): HistoryEntry | null {
	const link = readSearchLink(url, window.location.origin);
	if (!link) return null;
	const { submitted, view } = readSearchQuery(link.query, defaults.pageSize);
	// Omit the collocation scorer selection from the history, since it's not relevant for reconstructing the query identity
	const {
		params: { scorertype: _scorer, ...params },
		encoded: form,
	} = submitted;
	const { groupBy } = view;
	return Object.freeze({
		url: link.href,
		resultsPath: link.resultsPath,
		timestamp,
		viewedResults: link.results,
		groupBy,
		collocation: !!params.colltype,
		hasGapValues: !!params.pattgapdata,
		identity: stableStringify({ corpus: link.corpus, params, form, groupBy: [...groupBy].sort() }),
		displayValues: { pattern: displayValues?.pattern || params.patt || '-', filters: displayValues?.filters || params.filter || '-' },
	});
}

export class QueryHistory {
	private readonly storedEntries = shallowRef<HistoryEntry[]>([]);
	private readonly storageKey: string;
	private readonly indexLastModified: string;

	constructor({ id, timeModified }: Pick<Corpus, 'id' | 'timeModified'>) {
		this.storageKey = `cf/history/${id}`;
		this.indexLastModified = timeModified;
		this.load();
	}

	get entries() {
		return this.storedEntries.value;
	}

	addEntry(entry: HistoryEntryInput) {
		const fullEntry = createEntry(entry);
		if (!fullEntry) return;
		this.save([fullEntry, ...this.entries.filter(entry => entry.identity !== fullEntry.identity)].slice(0, 200));
	}

	removeEntry(index: number) {
		const entries = [...this.entries];
		entries.splice(index, 1);
		this.save(entries);
	}

	clear() {
		this.save([]);
	}

	private load() {
		if (!this.indexLastModified) return;
		try {
			const json = window.localStorage.getItem(this.storageKey);
			if (!json) return;
			const stored: LocalStorageState = JSON.parse(json);
			if (stored.indexLastModified !== this.indexLastModified) {
				window.localStorage.removeItem(this.storageKey);
				return;
			}
			const entries = stored.history
				.filter(entry => typeof entry?.url === 'string')
				.map(entry => createEntry(entry))
				.filter(entry => entry !== null)
				.filter((entry, index, entries) => entries.findIndex(other => other.identity === entry.identity) === index);
			if (stored.version !== version) this.save(entries);
			else this.storedEntries.value = entries;
		} catch (error) {
			debugLog('history', 'Could not read search history from local storage', error);
		}
	}

	private save(entries: HistoryEntry[]) {
		this.storedEntries.value = entries;
		if (!this.indexLastModified) return;
		const stored: LocalStorageState = {
			version,
			history: entries.map(({ url, timestamp, displayValues }) => ({ url, timestamp, displayValues })),
			indexLastModified: this.indexLastModified,
		};
		try {
			window.localStorage.setItem(this.storageKey, JSON.stringify(stored));
		} catch (error) {
			debugLog('history', 'Could not save search history to local storage', error);
		}
	}
}

export const [queryHistoryKey, , useQueryHistory] = createAppInjection<QueryHistory>('query-history');
