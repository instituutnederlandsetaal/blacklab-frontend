<template>
	<HtmlRenderer :content="content" execute-scripts parse-string-as-html @settled="pageBootstrap.markScriptsReady" />
</template>

<script setup lang="ts">
import { usePageBootstrap } from '@/app/router/page-bootstrap';

import { useFrontendApi } from '@/shared/api';
import { useRequestResource } from '@/shared/utils/loadable/loadable-request-resource';

import HtmlRenderer from '@/shared/ui/HtmlRenderer.vue';

const props = defineProps<{ pageName: string; corpusId?: string }>();
const api = useFrontendApi();
const pageBootstrap = usePageBootstrap();
const { current: content } = useRequestResource(({ pageName, corpusId }) => api.getPage(pageName, corpusId), {
	source: () => ({ pageName: props.pageName, corpusId: props.corpusId }),
});
</script>
