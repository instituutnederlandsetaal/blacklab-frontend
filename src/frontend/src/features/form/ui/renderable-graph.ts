import { computed, shallowReactive, toValue } from 'vue';

import { createRenderedNodeProps } from '@/features/form/model/field-component-props';
import type { FormRuntime } from '@/features/form/model/form-runtime';
import { getAllNodes } from '@/features/form/model/form-utils';
import type { FormIssue, FormNode, FormOverrides } from '@/features/form/model/types';
import { isOverridden } from '@/features/form/model/types/blacklab-params';
import type { AnyVueComponent } from '@/types/helpers';

import useUid from '@/shared/utils/uid';

import ContainerRenderer from './ContainerRenderer.vue';
import FieldRenderer from './FieldRenderer.vue';

export type RenderableFormNode = {
	is: AnyVueComponent;
	props: Record<string, unknown>;
};

/** Convert declarative form nodes into the component/props descriptors consumed by FormSystem. */
export function renderFormNode(node: FormNode, runtime: Pick<FormRuntime, 'state' | 'cachedFieldValues'>, overridableParams?: readonly (keyof FormOverrides)[]): RenderableFormNode {
	const idSuffix = useUid();

	if (node.kind === 'container' || node.kind === 'form') {
		const props = createRenderedNodeProps(node, ['component', 'children']) as Record<string, unknown>;
		const overrides = node.kind === 'form' ? node.target.overridableParams : overridableParams;
		props.children = node.children.map(child => {
			const rendered = renderFormNode(child, runtime, overrides);
			if (node.mode !== 'tabs' || (!overrides && !node.tabBadges)) return rendered;
			const fields = getAllNodes(child, 'field');
			const status = computed(() => {
				const showBadges = toValue(node.tabBadges);
				let count = 0;
				let issue: FormIssue | undefined;
				for (const field of fields) {
					if (isOverridden(field.controller.outputs, overrides, runtime.state.rawOverrides.value)) continue;
					const values = runtime.cachedFieldValues(field);
					if (showBadges && values.emissions.length) count++;
					const feedback = values.issues.find(entry => entry.fieldId);
					if (!issue || feedback?.severity === 'error') issue = feedback;
				}
				return { count, issue };
			});
			return {
				...rendered,
				get status() {
					return status.value;
				},
			};
		});
		return {
			is: node.component ?? ContainerRenderer,
			props: shallowReactive(props),
		};
	}

	if (node.kind === 'field') {
		const props: Record<string, unknown> = {
			id: node.id,
			title: node.title,
			field: node,
			htmlId: `${node.id}_${idSuffix}`,
			getIssue: () => runtime.cachedFieldValues(node).issues.find(issue => issue.fieldId === node.id),
			// Embedded editors inherit the disabled state of the field that owns the output.
			get disabled() {
				return isOverridden(node.controller.outputs, overridableParams, runtime.state.rawOverrides.value);
			},
			get modelValue() {
				return runtime.state.state.value[node.id];
			},
			'onUpdate:modelValue': (value: unknown) => {
				runtime.state.state.value[node.id] = value;
			},
		};
		return {
			is: FieldRenderer,
			props: shallowReactive(props),
		};
	}

	return {
		is: node.component,
		props: shallowReactive(createRenderedNodeProps(node, ['component', 'kind']) as Record<string, unknown>),
	};
}
