import type { ParallelFieldConfig } from '@/features/form/fields/parallel-field';
import type { FormBuilder } from '@/features/form/model/builder/form-shape-builder';
import { compileFormNode } from '@/features/form/model/compile/form';
import { expertQueryController, parallelController, restoreCanonicalPatternInParallelField } from '@/features/form/model/controllers';
import { createDefaultFormState, type NewFormState } from '@/features/form/model/form-state';
import { findPathToNode, getAllNodes, isContainerNode, walkFormNodes } from '@/features/form/model/form-utils';
import { FORM_QUERY_KEYS, formQueryCodec, persistenceFields } from '@/features/form/model/persistence/query';
import { queryOverrides, type CompiledParams } from '@/features/form/model/types/blacklab-params';
import { restoreFieldState } from '@/features/form/model/types/form-controllers';
import type { FormIssue, SummaryEntry } from '@/features/form/model/types/form-output';
import type { FormBoundaryNode, FormFieldNode, FormNode } from '@/features/form/model/types/form-shape';

import { collectField } from '../compile/gather';

export type RestoredForm = {
	state: NewFormState & { issues: FormIssue[] };
	/** Links without a matching form use the submitted query text in history. */
	summaries: SummaryEntry[] | null;
};

function matchForm(definition: FormBuilder, requested: FormBoundaryNode | null, canonical: CompiledParams) {
	if (canonical.colltype) {
		// A customization can detach a registered form and put a replacement in the graph.
		const candidates = getAllNodes(definition.getRoot(), 'form').filter(form => form.target.supportedEndpoints.includes('collocations'));
		return candidates.find(form => form.id === requested?.id) ?? candidates[0] ?? null;
	}
	// A stale selector must not turn a regular pattern into a collocation search.
	if (canonical.patt && requested?.target.supportedEndpoints.includes('collocations')) return null;
	return requested;
}

function findExpertFallback(definition: FormBuilder, canonicalPattern: string, canonicalSearchfield: string | undefined): { form: FormBoundaryNode; fieldId: string; state: unknown } | null {
	for (const form of definition.formsList) {
		for (const f of walkFormNodes(form, 'field')) {
			if (f.controller.kind === expertQueryController.kind) return { form, fieldId: f.id, state: canonicalPattern };
			if (f.controller.kind !== parallelController.kind) continue;

			const parallelField = f as FormFieldNode & ParallelFieldConfig;
			if (parallelField.childFieldTemplate.controller.kind !== expertQueryController.kind) continue;
			const state = restoreCanonicalPatternInParallelField(parallelField, definition.context, canonicalPattern, canonicalSearchfield);
			if (!state) continue;
			return { form, fieldId: f.id, state };
		}
	}
	return null;
}

/** Each container opens its first child with a restored field, including on shared paths. */
function selectRestoredFieldPaths(node: FormNode, restored: Set<FormFieldNode>, uiState: NewFormState['uiState']): boolean {
	if (node.kind === 'field') return restored.has(node);
	if (!isContainerNode(node)) return false;
	let selected = false;
	for (const child of node.children) {
		if (selectRestoredFieldPaths(child, restored, uiState) && !selected) {
			uiState[node.id] = child.id;
			selected = true;
		}
	}
	return selected;
}

function restoreTabSelections(definition: FormBuilder, tabs: string[] | undefined, uiState: NewFormState['uiState'], issues: FormIssue[]): boolean {
	let restored = false;
	if (tabs?.length === 0) issues.push({ severity: 'warning', message: 'Persisted tab selection has no value.' });
	for (const tab of tabs ?? []) {
		const [containerKey, childKey, extra] = tab.split(':');
		if (!containerKey || !childKey || extra !== undefined) {
			issues.push({ severity: 'warning', message: `Invalid persisted tab selection '${tab}'.` });
			continue;
		}
		const container = definition.getNode(containerKey);
		if (!isContainerNode(container)) {
			issues.push({ severity: 'warning', message: `No current form container accepts persisted tab key '${containerKey}'.` });
			continue;
		}
		if (!container.children.some(child => child.id === childKey)) {
			issues.push({ severity: 'warning', message: `No child '${childKey}' exists in persisted tab container '${containerKey}'.` });
			continue;
		}
		uiState[container.id] = childKey;
		restored = true;
	}
	return restored;
}

export function restoreForm(definition: FormBuilder, query: Record<string, unknown>, canonical: CompiledParams = {}): RestoredForm {
	const { fields, metadata } = formQueryCodec.read(query);
	const selector = metadata.get(FORM_QUERY_KEYS.formSelector);
	const tabs = metadata.get(FORM_QUERY_KEYS.tabSelections);

	const requestedId = selector?.[0];
	const requested = definition.getForm(requestedId ?? '');
	const matched = matchForm(definition, requested, canonical);
	const form = matched ?? definition.formsList[0];
	if (!form) throw new Error('Cannot restore form state because the form builder has no form nodes.');
	const issues: FormIssue[] = [];
	if (selector && !requested) {
		issues.push({ severity: 'warning', message: requestedId ? `No current form accepts persisted selector '${requestedId}'.` : 'Persisted form selector has no value.' });
	}

	const state = createDefaultFormState(definition.context, ...definition.nodeList);
	const keys = persistenceFields(walkFormNodes(form, 'field'), definition.context, issues);
	const restoredFields = new Set<FormFieldNode>();
	for (const [key, field] of keys) {
		const values = fields.get(key);
		fields.delete(key);
		if (values?.length === 0) {
			issues.push({ severity: 'warning', message: `Persisted field '${key}' for '${field.id}' has no value.` });
			continue;
		}
		try {
			if (values && values.length > 1) throw new Error('Cannot restore field persistence from multiple URL values.');
			const payload = values?.[0] ?? field.controller.persistence.encodedValueFromQuery?.(canonical, field);
			if (payload == null) continue;
			state.state[field.id] = restoreFieldState(field, payload, definition.context);
			restoredFields.add(field);
		} catch (error) {
			issues.push({ severity: 'error', message: `Could not restore persisted field '${key}' for '${field.id}': ${error instanceof Error ? error.message : String(error)}` });
		}
	}
	selectRestoredFieldPaths(form, restoredFields, state.uiState);
	const restoredTab = restoreTabSelections(definition, tabs, state.uiState, issues);
	for (const key of fields.keys()) issues.push({ severity: 'warning', message: `No current form field accepts persisted key '${key}'.` });

	const fallback = !canonical.colltype && !restoredFields.size && !restoredTab && canonical.patt ? findExpertFallback(definition, canonical.patt, canonical.searchfield) : null;
	if (fallback) state.state[fallback.fieldId] = fallback.state;
	const activeForm = fallback?.form ?? form;
	const path = findPathToNode(definition.getRoot(), activeForm.id) ?? [];
	for (let i = 1; i < path.length; i++) state.uiState[path[i - 1]] = path[i];

	const { params, summaries } = compileFormNode(activeForm, state, field => collectField(field, state.state[field.id], definition.context));
	state.rawOverrides = queryOverrides(activeForm.target.overridableParams, params, canonical);
	return {
		state: { ...state, issues },
		summaries: matched && !fallback ? summaries : null,
	};
}
