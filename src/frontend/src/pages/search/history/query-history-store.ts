import { stripIndent } from 'common-tags';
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
export type FullHistoryEntry = Required<HistoryEntryInput> & {
	identity: string;
	corpusId: string;
	path: string;
	viewedResults: string;
	groupBy: string[];
	collocation: boolean;
	exportResults: string | null;
	hasGapValues: boolean;
};
const version = 12;

type LocalStorageState = {
	indexLastModified: string;
	version: number;
	history: HistoryEntryInput[];
};

function createEntry({ url, displayValues, timestamp = Date.now() }: HistoryEntryInput, runtime?: FormRuntime | null): FullHistoryEntry | null {
	const link = readSearchLink(url, window.location.origin);
	if (!link) return null;
	const { submitted, view, exploreMode } = readSearchQuery(link.query, defaults.pageSize);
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
		exportResults: exploreMode ?? link.results,
		identity: stableStringify({ corpus: link.corpus, params, form, groupBy: [...groupBy].sort() }),
		displayValues: { pattern: displayValues?.pattern || summary.pattern || '-', filters: displayValues?.filters || summary.filter || '-' },
	});
}

const get = {
	asFile: (entry: FullHistoryEntry) => {
		const date = new Date().toLocaleString('en-EN', {
			hour12: false,
			year: '2-digit',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
		});
		const { groupBy, exportResults, hasGapValues } = entry;
		const fileContents = stripIndent`
			# Date: ${date}
			# Results: ${exportResults || '-'}
			# Pattern: ${entry.displayValues.pattern || '-'}
			# Filters: ${entry.displayValues.filters || '-'}
			# Grouping: ${groupBy.join(',')}
			# Contains gap values: ${hasGapValues ? 'yes' : 'no'}

			#####
			${btoa(JSON.stringify({ version, url: entry.url }).replace(/[\u0080-\uffff]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')))}
			#####`;
		return {
			file: new Blob([fileContents], { type: 'text/plain;charset=utf-8' }),
			fileName: `query_${date}.txt`,
		};
	},
	fromFile: async (file: Pick<File, 'name' | 'text'>) => {
		try {
			const contents = await file.text();
			const base64 = (contents.split('#####').at(-2) ?? contents).replace(/#.*(?:\r\n|\n|\r|$)/g, '').trim();
			const entry = JSON.parse(atob(base64));
			const url: unknown = entry?.url;
			if (entry?.version == null || typeof url !== 'string' || !readSearchLink(url, window.location.origin)) throw new Error('Missing search results URL.');
			return { url };
		} catch (error) {
			debugLog('history', 'Cannot import query from file: ', file.name, error);
			throw new Error(`Could not read query file '${file.name}'.`);
		}
	},
};

export class QueryHistory {
	private readonly entries = shallowRef<FullHistoryEntry[]>([]);
	private readonly storageKey: string;
	private readonly indexLastModified: string;
	readonly get = get;
	readonly getState = () => this.entries.value;

	constructor({ id, timeModified }: Pick<Corpus, 'id' | 'timeModified'>) {
		this.storageKey = `cf/history/${id}`;
		this.indexLastModified = timeModified;
		this.reload();
	}

	readonly actions = {
		addEntry: (entry: HistoryEntryInput, runtime?: FormRuntime | null) => {
			const fullEntry = createEntry(entry, runtime);
			if (!fullEntry) return false;
			this.save([fullEntry, ...this.entries.value.filter(entry => entry.identity !== fullEntry.identity)].slice(0, 200));
			return true;
		},
		removeEntry: (index: number) => {
			const entries = [...this.entries.value];
			entries.splice(index, 1);
			this.save(entries);
		},
		clear: () => this.save([]),
	};

	reload() {
		this.entries.value = [];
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
			else this.entries.value = entries;
		} catch (error) {
			debugLog('history', 'Could not read search history from local storage', error);
		}
	}

	private save(entries: FullHistoryEntry[]) {
		this.entries.value = entries;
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
