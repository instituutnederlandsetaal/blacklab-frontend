import type { ParallelFieldConfig } from '@/features/form/fields/parallel-field';
import type { FormBuilder } from '@/features/form/model/builder/form-shape-builder';
import { compileFormNode } from '@/features/form/model/compile/form';
import { expertQueryController, parallelController, restoreCanonicalPatternInParallelField } from '@/features/form/model/controllers';
import { createDefaultFormState, type NewFormState } from '@/features/form/model/form-state';
import { findPathToNode, getAllNodes, isContainerNode, walkFormNodes } from '@/features/form/model/form-utils';
import { FORM_QUERY_KEYS, formQueryCodec, resolveFormResult } from '@/features/form/model/persistence/query';
import { resolvePersistenceSchema } from '@/features/form/model/persistence/schema';
import type { FormOverrides, CompiledOutputs } from '@/features/form/model/types/blacklab-params';
import { restoreFieldState } from '@/features/form/model/types/form-controllers';
import type { FormIssue } from '@/features/form/model/types/form-output';
import type { CompiledFormResult } from '@/features/form/model/types/form-result';
import type { FormBoundaryNode, FormFieldNode, FormNode } from '@/features/form/model/types/form-shape';

type RestoredFormState = NewFormState & {
	issues: FormIssue[];
};

export type RestoredForm = {
	state: RestoredFormState;
	submittedResult: CompiledFormResult | null;
};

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

/** Each container opens its first child with a persisted field, including on shared paths. */
function selectPersistedFieldPaths(node: FormNode, persisted: Set<FormFieldNode>, uiState: NewFormState['uiState']): boolean {
	if (node.kind === 'field') return persisted.has(node);
	if (!isContainerNode(node)) return false;
	let selected = false;
	for (const child of node.children) {
		if (selectPersistedFieldPaths(child, persisted, uiState) && !selected) {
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

export function restoreForm(definition: FormBuilder, query: Record<string, unknown>, canonical: FormOverrides = {}): RestoredForm {
	const { fields, metadata } = formQueryCodec.read(query);
	const selector = metadata.get(FORM_QUERY_KEYS.formSelector);
	const tabs = metadata.get(FORM_QUERY_KEYS.tabSelections);

	const requestedId = selector?.[0];
	const requested = definition.getForm(requestedId ?? '');
	let selected: FormBoundaryNode | undefined = requested ?? undefined;
	if (canonical.colltype) {
		const available = getAllNodes(definition.getRoot(), 'form').filter(node => node.target.supportedEndpoints.includes('collocations'));
		selected = available.find(node => node.id === requestedId) ?? available[0];
	} else if (canonical.patt && selected?.target.supportedEndpoints.includes('collocations')) {
		selected = undefined;
	}
	const form = selected ?? definition.formsList[0];
	if (!form) throw new Error('Cannot restore form state because the form builder has no form nodes.');
	const issues: FormIssue[] = [];
	if (selector && !requested) {
		issues.push({ severity: 'warning', message: requestedId ? `No current form accepts persisted selector '${requestedId}'.` : 'Persisted form selector has no value.' });
	}

	const state = createDefaultFormState(definition.context, ...definition.nodeList);
	const schema = resolvePersistenceSchema(form, definition.context);
	const persistedFields = new Set<FormFieldNode>();
	let restoredField = false;
	for (const [field, key] of schema.keys) {
		const values = fields.get(key);
		fields.delete(key);
		if (values?.length === 0) {
			issues.push({ severity: 'warning', message: `Persisted field '${key}' for '${field.id}' has no value.` });
			continue;
		}
		try {
			const payload = values ? (values.length === 1 ? values[0] : values) : field.controller.persistence.fromQuery?.(canonical);
			if (payload == null) continue;
			persistedFields.add(field);
			state.state[field.id] = restoreFieldState(field, payload, definition.context);
			restoredField = true;
		} catch (error) {
			issues.push({ severity: 'error', message: `Could not restore persisted field '${key}' for '${field.id}': ${error instanceof Error ? error.message : String(error)}` });
		}
	}
	selectPersistedFieldPaths(form, persistedFields, state.uiState);
	const restoredTab = restoreTabSelections(definition, tabs, state.uiState, issues);
	for (const key of fields.keys()) issues.push({ severity: 'warning', message: `No current form field accepts persisted key '${key}'.` });

	const fallback = !canonical.colltype && !restoredField && !restoredTab && canonical.patt ? findExpertFallback(definition, canonical.patt, canonical.searchfield) : null;
	if (fallback) state.state[fallback.fieldId] = fallback.state;
	const activeForm = fallback?.form ?? form;
	const path = findPathToNode(definition.getRoot(), activeForm.id) ?? [];
	for (let i = 1; i < path.length; i++) state.uiState[path[i - 1]] = path[i];

	const result = compileFormNode(activeForm, state, definition.context, activeForm === form ? schema : undefined);
	const baseline: CompiledOutputs = result.params;
	const unmatched = activeForm.target.queryOutputs.filter(key => canonical[key] !== undefined && canonical[key] !== baseline[key]);
	state.rawOverrides = Object.fromEntries(unmatched.map(key => [key, canonical[key]]));
	result.issues.unshift(...issues);
	return {
		state: { ...state, issues: [...schema.issues, ...issues] },
		submittedResult: !fallback && selected ? resolveFormResult(activeForm.target, result, state.rawOverrides) : null,
	};
}
