<template>
	<div v-if="shouldRender" :class="['article-pagination', ready ? '' : 'loading']" title="Hold to drag">
		<template v-if="paginationInfo">
			<div class="pagination-container">
				<label style="white-space: nowrap;">Page</label>
				<div class="pagination-wrapper">
					<Pagination v-bind="paginationInfo" :editable="false" :showOffsets="false" @change="handlePageNavigation"/><br>
				</div>
			</div>
			<hr v-if="hitInfo || loadingForAwhile">
		</template>

		<div v-if="hitInfo" class="pagination-container">
			<label>Hit</label>
			<div class="pagination-wrapper">
				<Pagination v-bind="hitInfo" :editable="false" :showOffsets="false" @change="handleHitNavigation"/><br>
			</div>
		</div>
		<template v-else-if="loadingForAwhile">
			<Spinner size="20"/>
			<label>Loading hits...</label>
		</template>
	</div>
</template>

<script lang="ts">

import Vue from 'vue';
import URI from 'urijs';

import { blacklab } from '@/api';
import { BLHitResults } from '@/types/blacklabtypes';

import Pagination from '@/components/Pagination.vue';
import { debugLogCat } from '@/utils/debug';
import { binarySearch } from '@/utils';

import Spinner from '@/components/Spinner.vue';

import 'jquery-ui';
import 'jquery-ui/ui/widgets/draggable';


// NOTE: wordend in blacklab parameters is exclusive (wordstart=0 && wordend=100 returns words at index 0-99)

// NOTE: this is a ugly piece of code, but hey it works /shrug
export default Vue.extend({
	components: { Pagination, Spinner },
	data: () => ({
		hits: null as null|Array<[number, number]>,
		hitElements: [...document.querySelectorAll('.hl')] as HTMLElement[],
		/** Set during init. */
		currentHitInPage: undefined as number|undefined,
		loadingForAwhile: false,
		pageSize: PAGE_SIZE,

		PAGE_START,
		PAGE_END
	}),
	computed: {
		ready(): boolean { return !!this.hits; },
		shouldRender(): boolean { return !!(this.loadingForAwhile || this.paginationInfo || this.hitInfo); },

		firstVisibleHitIndex(): number {
			if (!this.ready) { return 0; }
			const firstVisibleHitIndex = this.hits!.findIndex(([start, end]) => start >= PAGE_START);
			return firstVisibleHitIndex >= 0 ? firstVisibleHitIndex : this.hits!.length - 1;
		},

		currentHitIndex(): number|undefined { return this.currentHitInPage != null ? (this.firstVisibleHitIndex + this.currentHitInPage) : undefined; },

		paginationInfo(): undefined|{
			page: number,
			maxPage: number,
			minPage: number,
			disabled: boolean,
			pageActive: boolean,
			showTotal: boolean,
		} {
			// Don't bother if we're showing the entire document
			if (PAGE_START <= 0 && PAGE_END >= DOCUMENT_LENGTH) {
				return undefined;
			}

			// It can happen we're not showing a page as intended, but showing a larger or smaller part.
			// (if the user edited the url manually for example)
			// We reflect this in the pagination widget
			const isOnExactPage = (PAGE_START % PAGE_SIZE!) === 0 && (PAGE_END === (PAGE_START + PAGE_SIZE!) || PAGE_END === DOCUMENT_LENGTH)
			return {
				page: Math.floor(PAGE_START / PAGE_SIZE!),
				maxPage: Math.floor(DOCUMENT_LENGTH / PAGE_SIZE!),
				minPage: 0,
				disabled: false,
				pageActive: isOnExactPage,
				showTotal: Math.floor(DOCUMENT_LENGTH / PAGE_SIZE!) > 1,
			}
		},
		hitInfo(): undefined|{
			page: number,
			maxPage: number,
			minPage: number,
			disabled: boolean,
			pageActive: boolean,
			showTotal: boolean,
		} {
			if (!this.ready) { return undefined; }
			if (this.hits!.length === 0) return undefined;

			const isOnHit = this.currentHitInPage != null;
			return {
				page: this.currentHitIndex || this.firstVisibleHitIndex,
				maxPage: this.hits!.length-1,
				minPage: 0,
				disabled: false,
				pageActive: isOnHit,
				showTotal: this.hits!.length > 1,
			}
		},
	},
	methods: {
		/** Navigate to the page with specific index. Optionally to a specific hit within the page. (The hit number should be the index of the hit in the new page. I.e 0 for the first hit on that page) */
		handlePageNavigation(page: number, hit?: number) {
			let wordstart: number|undefined = page * PAGE_SIZE!;
			let wordend: number|undefined = (page + 1) * PAGE_SIZE!;
			if (wordstart <= 0) { wordstart = undefined; }
			if (wordend >= DOCUMENT_LENGTH) { wordend = undefined; }

			const newUrl = new URI().setSearch({wordstart, wordend, findhit: undefined}).fragment(hit != null ? hit.toString() : '').toString();
			debugLogCat('history', `Setting window.location.href to ${newUrl}`);
			window.location.href = newUrl;
		},
		handleHitNavigation(index: number) {
			const indexInThisPage = index - this.firstVisibleHitIndex;
			if (indexInThisPage >= this.hitElements.length || indexInThisPage < 0) {
				const pageOfNewHit = Math.floor(this.hits![index][0] / PAGE_SIZE!);
				const startOfNewPage = pageOfNewHit * PAGE_SIZE!;
				const endOfNewPage = (pageOfNewHit + 1) * PAGE_SIZE!;

				// find index in new page
				let firstHitOnNewPage = Number.MAX_SAFE_INTEGER;
				for (let n = 0; n < this.hits!.length; ++n) {
					const [s, e] = this.hits![n];
					if (s >= startOfNewPage) { firstHitOnNewPage = Math.min(firstHitOnNewPage, n); }
				}

				const indexInNewPage = index - firstHitOnNewPage;

				this.handlePageNavigation(pageOfNewHit, indexInNewPage)
				return;
			}

			if (this.currentHitInPage != null) {
				const prevHit = this.hitElements[this.currentHitInPage!];
				prevHit.classList.remove('active');
			}

			const nextHit = this.hitElements[indexInThisPage];
			nextHit.classList.add('active');
			nextHit.scrollIntoView({block: 'center', inline: 'center'});
			this.currentHitInPage = index - this.firstVisibleHitIndex;
		}
	},
	watch: {
		currentHitInPage() {
			const url = window.location.pathname + window.location.search + (this.currentHitInPage == null ? '' : `#${this.currentHitInPage.toString(10)}`);
			debugLogCat('history', `Calling replaceState with URL: ${url}`);
			window.history.replaceState(undefined, '', url);
		},
	},
	mounted() {
		this.$forceUpdate(); // updated() sometimes not called?
	},
	updated() {
		if (this.$el && this.$el.nodeType === 1) { // sometimes it's a comment if our top v-if is false.
			//@ts-ignore
			$(this.$el).draggable();
		}
	},
	created() {
		// There are two ways the url can contain a reference to a specific hit we should outline/scroll to
		// first: the hash as an index (#10 for the 10th hit on this page for example - this is when someone got sent the page from someone else, or when refreshing the page)
		// second: the ?findhit parameter, contains the token offset where the hit starts

		const urlParams = new URI().search(true);
		const hasFindHit = urlParams.findhit != null && String(urlParams.findhit).length > 0;

		const tryHighlightIndexOnCurrentPage = (): boolean => {
			if (!window.location.hash) {
				return false;
			}

			const hitInPage = Number(window.location.hash.substring(1));
			if (hitInPage == null || isNaN(hitInPage) || hitInPage >= this.hitElements.length || hitInPage < 0) {
				// clean up the hash
				const url = window.location.pathname + window.location.search;
				window.history.replaceState(undefined, '', url); // setting hash to '' won't remove '#'
				return false;
			}
			
			this.hitElements[hitInPage].classList.add('active');
			this.hitElements[hitInPage].scrollIntoView({block: 'center', inline: 'center'});
			this.currentHitInPage = hitInPage;
			return true;
		}

		const tryHighlightFromHitStart = () => {
			// Extract the info we need and fix up the url. Pagination parameters may be missing.
			const findHit: number = Number(new URI().search(true).findhit);
			const url = new URI().removeSearch('findhit');
			if (DOCUMENT_LENGTH >= 0) url.setSearch('wordstart', PAGE_START).setSearch('wordend', PAGE_END);
			else url.removeSearch('wordstart').removeSearch('wordend');
			window.history.replaceState(undefined, '', url.toString());

			if (!this.hits || isNaN(findHit) || findHit < 0) {
				debugLogCat('article', `Invalid findhit in URL: ${findHit}`);
				return;
			}
			const index = binarySearch(this.hits, h => findHit - h[0]);
			if (index < 0) {
				debugLogCat('article', `Findhit doesn't exist in document: ${findHit}`);
				return;
			}
			this.handleHitNavigation(index);
		}

		const loadHits = async () => {

			// Load all hits in the document (also those outside this page)
			const { query, field, searchfield, pattgapdata }: {
				query?: string,
				field?: string,
				searchfield?: string, // override in parallel corpus (e.g. show contents from field a; search starts from field B)
				pattgapdata?: string,
			} = new URI().search(true);

			if (!query) {
				this.hits = [];
				return;
			}
			
			/**
			 * Optionally request hits from a specific target field (parallel corpora).
			 *
			 * This is done by adding <code>rfield(..., targetField)</code> to the query.
			 */
			function optTargetField(query?: string, targetfield?: string) {
				if (query && targetfield) {
					const f = targetfield.replace(/'/g, "\\'");
					return "rfield(" + query + ", '" + f + "')";
				}
				return query;
			}
			const patt = optTargetField(query, searchfield && searchfield !== field ? field : undefined);
			
			const spinnerTimeout = setTimeout(() => this.loadingForAwhile = true, 3000);
			try {
				const hits: [number, number][] = [];
				for (let first = 0; ;) {
					const result = await blacklab.getHits<BLHitResults>(INDEX_ID, {
						docpid: DOCUMENT_ID,
						field: searchfield ?? field,
						patt,
						pattgapdata,
						first,
						number: 2 ** 31 - 1,
						context: 0,
						includetokencount: false,
						listvalues: '__do_not_send_anything__',
					}).request;
					for (const hit of result.hits) hits.push([hit.start, hit.end]);
					if (!result.summary.windowHasNext || !result.hits.length) break;
					first += result.hits.length;
				}
				this.hits = hits;
			} finally {
				clearTimeout(spinnerTimeout);
				this.loadingForAwhile = false;
			}
		}
		
		// If a hash is present, it takes precedence and can be highlighted immediately.
		const isHitHighlighted = tryHighlightIndexOnCurrentPage();
		loadHits()
		.then(() => {
			// Resolve findhit only if no valid hash target was highlighted.
			if (!isHitHighlighted && hasFindHit) {
				tryHighlightFromHitStart();
			}
		})
	}
});
</script>

<style lang="scss">
.article-pagination {
	&:not([style]) {
		top: 10%;
		right: 10%
	}
	position: fixed;
	z-index: 1000;
	border: 1px solid #ccc;
	background: white;
	box-shadow:  0px 3px 12px -2px rgba(0,0,0,0.6);
	border-radius: 3px;

	padding: 5px;

	> hr {
		margin: 5px 0;
	}

	>.pagination-container {
		display: flex;
		flex-direction: row;
		align-items: baseline;

		> label {
			margin: 0;
			flex: 0 auto;
			width: 5em;
			min-width: 5em;
			max-width: 5em;
		}

		>.pagination-wrapper {
			display: flex;
			justify-content: center;
			align-items: baseline;
			flex-wrap: nowrap;
			flex: 1 auto;
		}
	}
}

</style>
