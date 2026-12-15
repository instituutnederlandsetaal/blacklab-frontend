import type { ComponentCustomProperties } from 'vue';

import type { SearchFormMetadataField, SearchResultOverview, TextFieldState } from '../../dist/customization-api/index.d.ts';

// @ts-expect-error the frontend's translation plugin is private to the host app
type _HostTranslation = ComponentCustomProperties['$tAnnotDisplayName'];

const field: SearchFormMetadataField = { id: 'author', defaultDescription: '', defaultDisplayName: 'Author', uiType: 'text' };
// @ts-expect-error a script cannot change the field definition
field.uiType = 'select';

window.frontend.customizeSearchForm({
	customize(form) {
		const state: TextFieldState = { value: 'voorbeeld', caseSensitive: false };
		frontend.vue.h(form.components.TextField, { id: 'word', htmlId: 'word', displayName: 'Word', modelValue: state });
	},
});

function hasResults(overview: SearchResultOverview) {
	return overview.kind === 'hits' ? overview.hits.length > 0 : overview.groups.length > 0;
}

frontend.customizeSearchResults({ hitInfoColumn: { visible: hasResults, content: ({ document }) => document.metadata[field.id]?.[0] ?? null } });
