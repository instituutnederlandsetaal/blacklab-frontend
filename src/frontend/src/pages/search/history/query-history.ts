import { shallowRef } from 'vue';

import type { FormRuntime } from '@/features/form';
import { defaults } from '@/pages/search/model/results/results-state';
import { summarizeSubmittedSearch } from '@/pages/search/model/search-summary';
import { restoreSubmittedForm } from '@/pages/search/model/submitted-search';
import { readSearchQuery, readSearchLink } from '@/pages/search/url/search-query';
import type { Corpus } from '@/types/apptypes';

import { debugLog } from '@/shared/debug/debug';
import { stableStringify } from '@/shared/utils/stable-stringify';
import createAppInjection from '@/shared/vue/injection';

type HistoryEntryInput = { url: string; timestamp?: number; displayValues?: { pattern: string; filters: string } };
export type HistoryEntry = Required<HistoryEntryInput> & {
	identity: string;
	corpusId: string;
	path: string;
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

function createEntry({ url, displayValues, timestamp = Date.now() }: HistoryEntryInput, runtime?: FormRuntime | null): HistoryEntry | null {
	const link = readSearchLink(url, window.location.origin);
	if (!link) return null;
	const { submitted, view } = readSearchQuery(link.query, defaults.pageSize);
	const { params, form } = submitted;
	const { groupBy } = view;
	const compiled = runtime?.definition.context.corpus.indexId === link.corpus ? restoreSubmittedForm(runtime, submitted).submittedResult : null;
	const summary = summarizeSubmittedSearch(submitted, compiled);
	return Object.freeze({
		url: link.href,
		corpusId: link.corpus,
		path: link.path,
		timestamp,
		viewedResults: link.results,
		groupBy,
		collocation: !!params.colltype,
		hasGapValues: !!params.pattgapdata,
		identity: stableStringify({ corpus: link.corpus, params, form, groupBy: [...groupBy].sort() }),
		displayValues: { pattern: displayValues?.pattern || summary.pattern || '-', filters: displayValues?.filters || summary.filter || '-' },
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

	addEntry(entry: HistoryEntryInput, runtime?: FormRuntime | null) {
		const fullEntry = createEntry(entry, runtime);
		if (!fullEntry) return false;
		this.save([fullEntry, ...this.entries.filter(entry => entry.identity !== fullEntry.identity)].slice(0, 200));
		return true;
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
