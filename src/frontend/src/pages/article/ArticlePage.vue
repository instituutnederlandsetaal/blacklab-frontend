<template>
	<!-- TODO: i18n -->
	<div class="article" :class="containerClass">
		<div ref="article-pagination" title="Hold to drag" class="article-pagination" :style="paginationDraggable.style.value">
			<template v-if="validPaginationInfo.isLoaded() && validPaginationInfo.value.pageSize != null">
				<div class="pagination-container">
					<label>Page</label>
					<div class="pagination-wrapper">
						<Pagination showTotal :page="validPaginationInfo.value.page" :maxPage="validPaginationInfo.value.maxPage" :editable="false" :showOffsets="false" @change="handlePageNavigation" />
					</div>
				</div>
				<hr v-if="!hitToHighlight.isEmpty()" />
			</template>

			<div v-if="hitToHighlight.isLoaded()" class="pagination-container">
				<label>Hit</label>
				<div class="pagination-wrapper">
					<Pagination
						showTotal
						:page="hitToHighlight.value.hitIndexToHighlight"
						:page-active="hitToHighlight.value.isHitVisible"
						:maxPage="hitToHighlight.value.totalHits - 1"
						:editable="false"
						:showOffsets="false"
						@change="hits.isLoaded() ? articleState.showHit(hits.value[$event][0]) : void 0"
						@active="scrollCurrentHitIntoView"
					/>
				</div>
			</div>
			<template v-else-if="hitToHighlight.isLoading()">
				<Spinner size="20" />
				<label>Loading hits...</label>
			</template>
			<template v-else-if="hitToHighlight.isError()">
				<label>Error loading hits</label>
			</template>
		</div>

		<ul id="articleTabs" class="nav nav-tabs cf-panel-tab-header cf-panel-lg">
			<li :class="{ active: activeArticleTab === 'content' }"><a href="#content" @click.prevent="activeArticleTab = 'content'">Content</a></li>
			<li :class="{ active: activeArticleTab === 'metadata' }"><a href="#metadata" @click.prevent="activeArticleTab = 'metadata'">Metadata</a></li>
			<li :class="{ active: activeArticleTab === 'statistics' }"><a href="#statistics" @click.prevent="activeArticleTab = 'statistics'">Statistics</a></li>
		</ul>
		<div class="tab-content cf-panel-tab-body cf-panel-lg" style="padding-top: 35px">
			<div id="content" class="tab-pane" :class="{ active: activeArticleTab === 'content' }">
				<h2 v-if="corpus.isParallelCorpus && viewField" style="word-break: break-all">{{ $tAnnotatedFieldDisplayName(viewField) }}</h2>
				<HtmlRenderer :content="contentsHtml" @ready="scrollCurrentHitIntoView" @settled="pageBootstrap.markScriptsReady">
					<template #error="{ error }">
						<div class="alert alert-danger">Could not load document contents. {{ error.message }}</div>
						<Collapsible id="content_error" label="Show full diagnostics">
							<div class="well" style="overflow: auto; max-height: 300px; white-space: pre-line">
								{{ errorDiagnostics(error) }}
							</div>
						</Collapsible>
					</template>
				</HtmlRenderer>
			</div>

			<div id="metadata" class="tab-pane" :class="{ active: activeArticleTab === 'metadata' }">
				<HtmlRenderer :content="metadataHtml">
					<template #error="{ error }">
						<div class="alert alert-danger">Could not load document metadata. {{ error.message }}</div>
						<Collapsible id="metadata_error" label="Show full diagnostics">
							<div class="well" style="overflow: auto; max-height: 300px; white-space: pre-line">
								{{ errorDiagnostics(error) }}
							</div>
						</Collapsible>
					</template>
				</HtmlRenderer>
			</div>

			<div id="statistics" class="tab-pane" :class="{ active: activeArticleTab === 'statistics' }" v-if="activeArticleTab === 'statistics'">
				<h4 v-if="!statisticsEnabled" class="text-muted text-center">
					<em>{{ $t('article.statistics.notConfigured') }}</em>
				</h4>
				<p v-else-if="validPaginationInfo.isLoaded() && validPaginationInfo.value.lengthKnown === false" class="text-muted text-center">The token count for this field is unavailable.</p>
				<Spinner v-else-if="statistics.isLoading()" center size="60px" />
				<div v-else-if="statistics.isError()" class="text-center">
					<h3 class="text-danger">
						<em>{{ statistics.error.message }}</em>
					</h3>
					<br />
					<!-- TODO retry mechanic -->
					<!-- <button type="button" class="btn btn-lg btn-default" @click="error = null; load()">Retry</button> -->
				</div>

				<ArticlePageStatistics
					v-else-if="statistics.isLoaded()"
					:snippet="statistics.value.snippet"
					:document="statistics.value.document"
					:is-paginated="validPaginationInfo.isLoaded() && validPaginationInfo.value.pageSize != null"
				/>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { useDraggable, useLocalStorage, useWindowSize } from '@vueuse/core';
import { computed, defineAsyncComponent, ref, useTemplateRef, watch, watchEffect } from 'vue';

import * as ArticleStore from '@/app/legacy-stores/article-configuration-store';
import { usePageBootstrap } from '@/app/router/page-bootstrap';
import { useLayout } from '@/app/shell/layout';
import { useCfPageConfig, useCorpus } from '@/features/corpus/corpus-context';
import createTooltips from '@/pages/article/expandable-tooltips';
import { useArticlePageState } from '@/pages/article/model/article-page-state';

import { createArticleResources, type Input } from './model/article-resources';

import { useBlackLabApi, useFrontendApi } from '@/shared/api';
import type { ApiError } from '@/shared/api/lib/api-types';
import { Loadable } from '@/shared/utils/loadable/loadable-core';

import Collapsible from '@/shared/ui/Collapsible.vue';
import HtmlRenderer from '@/shared/ui/HtmlRenderer.vue';
import Pagination from '@/shared/ui/Pagination.vue';
import Spinner from '@/shared/ui/Spinner.vue';

const { containerClass } = useLayout();

const ArticlePageStatistics = defineAsyncComponent(() => import('@/pages/article/ArticlePageStatistics.vue'));

const blacklab = useBlackLabApi();
const pageBootstrap = usePageBootstrap();
const corpus = useCorpus().value;
const cfPageConfig = useCfPageConfig();
const articleState = useArticlePageState();
const activeArticleTab = ref<'content' | 'metadata' | 'statistics'>('content');

const inputs = computed<Input>(() => {
	const query = articleState.query.value;
	return { ...query, indexId: query.indexId === corpus.id ? corpus.id : null, mainField: corpus.mainAnnotatedField, pageSize: cfPageConfig.value.pageSize };
});

const statisticsEnabled = computed(() => ArticleStore.get.statisticsEnabled());
const {
	metadata,
	contents,
	hits,
	hitToHighlight,
	pagination: validPaginationInfo,
	statistics,
} = createArticleResources(blacklab, useFrontendApi(), inputs, () => activeArticleTab.value === 'statistics' && statisticsEnabled.value);
const metadataHtml = computed(() => Loadable.map(metadata.value, value => value.html));
const contentsHtml = computed(() => Loadable.map(contents.value, value => value.html));
const viewField = computed(() => corpus.allAnnotatedFieldsMap[inputs.value.field ?? corpus.mainAnnotatedField]);

function handlePageNavigation(page: number) {
	if (!validPaginationInfo.value.isLoaded() || validPaginationInfo.value.value.pageSize == null) return;
	void articleState.showPage(page, validPaginationInfo.value.value.pageSize);
}
function scrollCurrentHitIntoView() {
	const hit = hitToHighlight.value.value?.hl;
	if (!hit) return;

	activeArticleTab.value = 'content';
	window.requestAnimationFrame(() => hit.scrollIntoView({ block: 'center', behavior: 'smooth' }));
}
/** Prefer server diagnostics while keeping a readable fallback for the template. */
function errorDiagnostics(error: ApiError) {
	return error.diagnostics || error.message;
}

watch(
	() => hitToHighlight.value.value,
	(cur, prev) => {
		prev?.hl?.classList.remove('active');
		cur?.hl?.classList.add('active');
	},
	{ immediate: true },
);

watchEffect(onCleanup => {
	if (!contents.value.value?.html) return;
	const tooltipContext = createTooltips({
		mode: 'attributes',
		contentAttribute: 'data-tooltip-content',
		previewAttribute: 'data-tooltip-preview',
	});
	onCleanup(tooltipContext);
	createTooltips(
		{
			mode: 'title',
			excludeAttributes: ['toggle', 'tooltip-content', 'tooltip-preview'],
			tooltippableSelector: '.word[data-toggle="tooltip"]',
		},
		tooltipContext,
	);
});

const draggablePosition = useLocalStorage('article-page-pagination-screen-position', {
	x: Math.max(0, window.innerWidth * 0.9 - 150),
	y: window.innerHeight * 0.1,
});
const paginationDraggable = useDraggable(useTemplateRef('article-pagination'), {
	initialValue: draggablePosition,
});
const viewport = useWindowSize();
watchEffect(() => {
	paginationDraggable.x.value = draggablePosition.value.x = Math.min(Math.max(paginationDraggable.x.value, 0), viewport.width.value - 150);
	paginationDraggable.y.value = draggablePosition.value.y = Math.min(Math.max(paginationDraggable.y.value, 50), viewport.height.value - 50);
});
</script>

<style lang="scss">
.article-pagination {
	position: fixed;
	z-index: 100;
	border: 1px solid #ccc;
	background: white;
	box-shadow: 0px 3px 12px -2px rgba(0, 0, 0, 0.6);
	border-radius: 3px;

	padding: 5px;

	> hr {
		margin: 5px 0;
	}

	> .pagination-container {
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

		> .pagination-wrapper {
			display: flex;
			justify-content: center;
			align-items: baseline;
			flex-wrap: nowrap;
			flex: 1 auto;
		}
	}
}

#articleTabs {
	position: sticky;
	top: 50px;
	z-index: 1;
}

.hl {
	--bg-color: #337ab7;

	font-weight: bold;
	background-color: hsl(from var(--bg-color) h min(s * 1.2, 100) 92.5);
	color: black;
	border-radius: 3px;
	padding: 0 2px;
	font-size: 105%;

	&.active {
		/*text-decoration: underline;*/

		text-shadow:
			-1px -1px 0 white,
			1px -1px 0 white,
			-1px 1px 0 white,
			1px 1px 0 white;
		color: black;
		background-color: var(--bg-color);
		box-shadow: 0 0 10px var(--bg-color);
	}
}

.word,
.tooltip-hover {
	// Defined in main.css in the main webapp
	font-family: 'Helvetica Neue', 'Helvetica', 'Arial,sans-serif', 'Inl vmnw wnt';
}
.tooltip-open {
	text-decoration: underline;
}
.tooltip-hover {
	box-shadow: 0px 1px 7px -1px rgba(0, 0, 0, 0.2);
}

.p,
.paragraph {
	display: block;
	margin: 0 0 10px;
}

// Metadata table
#metadata td,
#metadata th {
	vertical-align: top;
}

#content-title:empty {
	display: none !important;
}
</style>
