import { computed, type ComputedRef } from 'vue';

import type { FormBuilder } from '@/features/form/model/builder/form-shape-builder';
import { createFormSubmission, compileFormNode, collectField, type FormDraft, type GatheredValues } from '@/features/form/model/compile';
import createFormState, { createDefaultFormState } from '@/features/form/model/form-state';
import type { CompiledFormResult } from '@/features/form/model/types/form-result';
import { renderFormNode } from '@/features/form/ui/renderable-graph';

import { compileFilterOverview } from './compile/filter-overview';

/**
 * A reactive form session for one static definition.
 *
 * The definition has no Vue state. All mutable state used by mounted components
 * lives here, so the runtime should only be replaced when structural definition
 * inputs change. Restoration produces immutable snapshots that are cloned during
 * hydration. Finish all builder/customization edits before constructing a
 * runtime; structural mutation afterward is unsupported.
 */
export class FormRuntime {
	public readonly state;
	private readonly fieldCache: Record<string, ComputedRef<GatheredValues>> = {};
	public readonly cachedFieldValues = ({ id }: { id: string }) => this.fieldCache[id].value;

	public constructor(public readonly definition: FormBuilder) {
		const { context, nodeList } = definition;
		this.state = createFormState(createDefaultFormState(context, ...nodeList));
		for (const node of nodeList) {
			if (node.kind === 'field') this.fieldCache[node.id] = computed(() => collectField(node, this.state.state.value[node.id], context));
		}
	}

	public renderableGraph() {
		return renderFormNode(this.definition.getRoot(), this);
	}

	private form(formId: string) {
		const form = this.definition.getForm(formId);
		if (!form) throw new Error(`Cannot compile unknown form '${formId}'.`);
		return form;
	}

	public draft(formId: string) {
		return compileFormNode(this.form(formId), this.state.getReactiveState(), this.cachedFieldValues);
	}

	public compile(formId: string): CompiledFormResult {
		return this.createSubmission(this.draft(formId));
	}

	public createSubmission(draft: FormDraft): CompiledFormResult {
		return createFormSubmission(draft, this.state.state.value, this.definition.context);
	}

	public filterOverview(formId: string) {
		return compileFilterOverview(this.form(formId), this.state.getReactiveState(), this.cachedFieldValues);
	}

	public reset() {
		this.state.replaceState(createDefaultFormState(this.definition.context, ...this.definition.nodeList));
	}

	public clearRawOverride(parameter: string) {
		delete this.state.rawOverrides.value[parameter as keyof typeof this.state.rawOverrides.value];
	}
}
