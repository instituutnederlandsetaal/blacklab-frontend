<template>
	<div style="height: 200px; min-height: 200px;">
		<div ref="editor" :style="{width: '100%', minHeight: options.theme? '100%' : `calc(100% - 1.5em)`}"></div>
		<label v-if="!options?.theme"><input type=checkbox v-model="darkmode"> Dark mode</label>
	</div>
</template>

<script lang="ts">
import Vue from 'vue';
import type * as Monaco from 'monaco-editor/editor';
import monaco from '@/vendor/monaco';

export default Vue.extend({
	props: {
		value: String,
		language: { default: 'text' },
		filename: { default: 'file.text' },
		options: Object as () => Monaco.editor.IStandaloneEditorConstructionOptions
	},
	data: () => ({
		editor: null as any as Monaco.editor.IStandaloneCodeEditor,
		emittedValue: '',
		// get system property
		darkmode: window.matchMedia('(prefers-color-scheme: dark)').matches,
	}),
	computed: {
		effectiveOptions(): Monaco.editor.IStandaloneEditorConstructionOptions {
			return { theme: this.darkmode ? 'vs-dark' : 'vs', ...this.options, };
		}
	},
	methods: {
		/** Name should include the language as extension. The language is supplied separately to enable highlighting. */
		createOrUpdateEditor(contents: string, name: string, language: string) {
			const newUri = monaco.Uri.file(name);
			let newModel = monaco.editor.getModels().find(m => m.uri.path === newUri.path);
			if (newModel) {
				newModel.setValue(contents);
				monaco.editor.setModelLanguage(newModel, language);
			}
			else newModel = monaco.editor.createModel(contents, language, newUri);

			if (this.editor)
				this.editor.setModel(newModel);
			return newModel;
		},
		updateValue(newValue: string) { if (this.editor) this.editor.setValue(newValue); },
		updateFileName(newName: string) { if (this.editor) this.createOrUpdateEditor(this.editor.getValue(), newName, this.language); },
		updateLanguage(newLang: string) { if (this.editor) monaco.editor.setModelLanguage(this.editor.getModel()!, newLang); },
		updateOptions(newOptions: Monaco.editor.IStandaloneEditorConstructionOptions) { if (this.editor) this.editor.updateOptions(newOptions); }
	},
	mounted() {
		this.editor = monaco.editor.create(this.$refs.editor as HTMLElement, {
			model: this.createOrUpdateEditor(this.value, this.filename, this.language),
			...this.effectiveOptions
		});
		this.editor.onDidChangeModelContent(() => {
			const value = this.editor.getValue();
			if (value !== this.value) {
				this.emittedValue = value;
				this.$emit('input', this.emittedValue);
			}
		});
	},

	watch: {
		// Assume a reference comparison is made first
		// https://stackoverflow.com/questions/23836825/is-javascript-string-comparison-just-as-fast-as-number-comparison
		// So long models *should* be okay, as long as vue doesn't copy the emitted input event string internally.
		value(newVal: string) {  if (newVal !== this.emittedValue) this.editor.setValue(newVal || ''); },
		language(newVal: string) { this.updateLanguage(newVal); },
		// if this changes we need to recreate the model unfortunately
		filename(newVal: string) { this.updateFileName(newVal); },
		effectiveOptions: { deep: true, handler(newVal: Monaco.editor.IStandaloneEditorConstructionOptions) { this.updateOptions(newVal); } }
	},
	beforeDestroy() {
		if (this.editor) this.editor.dispose();
		// @ts-ignore
		this.editor = null;
	}
});


</script>
