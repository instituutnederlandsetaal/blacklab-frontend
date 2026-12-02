<template>
	<div
		class="form-group filterfield"
		:id="htmlId"
		:data-filterfield-type="definition.componentName"
	>
		<label v-if="showLabel" class="col-xs-12" :for="inputId">{{displayName}} <Debug>(id: {{id}})</Debug></label>
		<Debug v-else><label class="col-xs-12">(id: {{id}})</label></Debug>
		<div class="col-xs-12">
			<Autocomplete
				type="text"
				class="form-control"

				useQuoteAsWordBoundary

				:id="inputId"
				:placeholder="displayName"
				:dir="textDirection"

				:get-data="getSuggestions"
				:format-suggestion="escapeAutocompletionForFilter"
				v-model="modelvalue"
			/>
		</div>
		<div class="col-xs-12" v-if="description">
			<small class="text-muted description"><em>{{ description }}</em></small>
		</div>
	</div>
</template>

<script lang="ts">
import { escapeAutocompletionForFilter } from '@/utils';
import Autocomplete from '@/components/Autocomplete.vue';
import FilterText from '@/components/filters/FilterText.vue';
import { blacklab, getAutocompleteFromUrl } from '@/api';

export default FilterText.extend({
	components: { Autocomplete },
	methods: { escapeAutocompletionForFilter },
	computed: {
		getSuggestions() {
			const source = this.definition.metadata as { field: string } | string | undefined;
			if (!source) return;
			if (typeof source === 'string') return (term: string) => getAutocompleteFromUrl(source, term);
			const { field } = source;
			if (field) return (term: string) => blacklab.getMetadataAutocomplete(INDEX_ID, field, term);
		},
		modelvalue: {
			get(): string { return this.value; },
			set(v: string) { this.e_input(v); }
		}
	},
});

</script>
