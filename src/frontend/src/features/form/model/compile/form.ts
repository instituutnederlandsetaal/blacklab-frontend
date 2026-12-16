import type { NewFormState } from '@/features/form/model/form-state';
import { encodeFormQuery } from '@/features/form/model/persistence/query';
import type { FormParams } from '@/features/form/model/types/blacklab-params';
import type { FormRuntimeContext } from '@/features/form/model/types/form-controllers';
import type { FormIssue, SummaryEntry } from '@/features/form/model/types/form-output';
import type { CompiledFormResult } from '@/features/form/model/types/form-result';
import type { FormBoundaryNode, FormFieldNode } from '@/features/form/model/types/form-shape';

import { gather, controllerIssue, type GatheredValues, type QueryState, type ReadFieldValues } from './gather';

export type FormDraft = {
	form: FormBoundaryNode;
	params: FormParams;
	summaries: SummaryEntry[];
	issues: FormIssue[];
	tabs: Set<string>;
	fields: ReadonlyMap<FormFieldNode, GatheredValues>;
};

export function compileFormNode(node: FormBoundaryNode, state: QueryState, readField: ReadFieldValues): FormDraft {
	const { target } = node;
	const { emissions, fields, issues, summaries, tabs } = gather(node, state, readField);
	const accepted = emissions.filter(({ name }) => {
		if (target.acceptedFieldOutputs.includes(name)) return true;
		issues.push({ severity: 'warning', message: `The form target does not accept output '${name}'; ignoring it.` });
		return false;
	});
	const params = target.compile(accepted, issues, state.rawOverrides);
	return { form: node, params, summaries, issues, tabs, fields };
}

export function createFormSubmission(draft: FormDraft, state: NewFormState['state'], context: FormRuntimeContext): CompiledFormResult {
	const { form, params, summaries } = draft;
	const { targetView, defaultResultPreset } = form.target;
	const issues = [...draft.issues];
	let resultPreset;
	for (const [field, values] of draft.fields) {
		if (!field.controller.getResultPreset || values.issues.some(issue => issue.fieldId || issue.severity === 'error')) continue;
		try {
			resultPreset = field.controller.getResultPreset(field, context, state[field.id]);
			if (resultPreset !== undefined) break;
		} catch (error) {
			issues.push(controllerIssue(field, error));
		}
	}
	const encoded = encodeFormQuery(draft, state, context, issues);
	return { formId: form.id, params, summaries, issues, encoded, targetView, resultPreset: resultPreset === undefined ? defaultResultPreset : resultPreset };
}
