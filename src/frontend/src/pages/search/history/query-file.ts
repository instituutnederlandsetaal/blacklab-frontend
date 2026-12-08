import type { HistoryEntry } from './query-history';

export function writeQueryFile(entry: HistoryEntry) {
	const date = new Date().toLocaleString('en-EN', {
		hour12: false,
		year: '2-digit',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
	});
	const contents = [
		`# Date: ${date}`,
		`# Results: ${entry.collocation ? 'collocations' : entry.viewedResults}`,
		`# Pattern: ${entry.displayValues.pattern}`,
		`# Filters: ${entry.displayValues.filters}`,
		`# Grouping: ${entry.groupBy.join(',')}`,
		`# Contains gap values: ${entry.hasGapValues ? 'yes' : 'no'}`,
		'',
		entry.url,
	].join('\n');
	return {
		file: new Blob([contents], { type: 'text/plain;charset=utf-8' }),
		fileName: `query_${date}.txt`,
	};
}
