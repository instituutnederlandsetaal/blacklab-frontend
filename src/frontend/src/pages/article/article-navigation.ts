import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import type { Router } from 'vue-router';

import type { Corpus } from '@/types/apptypes';

import { resolveAnnotatedField } from '@/shared/blacklab-helpers/corpus';
import { articleFields } from '@/shared/url/article-link';
import { queryString, queryNumber } from '@/shared/url/parameters';

export function createArticleNavigation(router: Router, corpus: MaybeRefOrGetter<Corpus | undefined>) {
	const document = computed(() => {
		const { name, params, query, hash } = router.currentRoute.value;
		const index = toValue(corpus);
		if (name !== 'article' || !index || index.id !== params.corpus || typeof params.docId !== 'string') return;

		const field = resolveAnnotatedField(index, queryString(query, 'field'))?.id;
		const source = queryString(query, 'searchfield', 'searchField');
		const searchfield = source ? resolveAnnotatedField(index, source)?.id : undefined;
		const patt = queryString(query, 'patt', 'query');
		return {
			docId: params.docId,
			// v4 bookmarks used #N for the zero-based highlight element on the displayed page.
			hitOnPage: /^#\d+$/.test(hash) ? Number(hash.slice(1)) : undefined,
			...articleFields({ field, searchfield, patt }, index.mainAnnotatedField),
			wordstart: queryNumber(query, 'wordstart'),
			wordend: queryNumber(query, 'wordend'),
			findhit: queryNumber(query, 'findhit'),
			patt,
			pattgapdata: queryString(query, 'pattgapdata'),
		};
	});

	function navigate(position: { wordstart?: number; wordend?: number; findhit?: number }) {
		const current = document.value;
		if (!current) return;
		const { path, hash, query } = router.currentRoute.value;
		return router.push({ path, hash: current.hitOnPage === undefined ? hash : '', query: { ...query, wordstart: position.wordstart, wordend: position.wordend, findhit: position.findhit } });
	}

	return {
		document,
		showPage: (page: number, pageSize: number) => navigate({ wordstart: page * pageSize, wordend: (page + 1) * pageSize }),
		showHit: (findhit: number) => navigate({ findhit }),
	};
}
