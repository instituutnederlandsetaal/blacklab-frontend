import type { StyleValue } from 'vue';

import type { AnyFormTarget } from '@/features/form/model/targets';
import type { FieldController } from '@/features/form/model/types/form-controllers';
import type { FormOutputProducer } from '@/features/form/model/types/form-output';
import type { ContainerBehavior, ContainerPresentation, FieldPresentation, FormNodeKind, FormValue, NodeAppearance } from '@/features/form/model/types/form-primitives';
import type { AnyVueComponent } from '@/types/helpers';

import type { QueryCombineMode } from '@/shared/blacklab-query/nodes';

export type { QueryCombineMode } from '@/shared/blacklab-query/nodes';

export type { FieldPresentation, FormNodeKind, FormValue } from '@/features/form/model/types/form-primitives';

/** The base for all form nodes */
export type BaseNode = NodeAppearance & {
	readonly id: string;
	title?: FormValue<string>;
};
// Container
// ==========================================================================================================================

export type BaseContainerNode = BaseNode &
	ContainerBehavior &
	ContainerPresentation & {
		readonly kind: 'container';
		/** Ordered graph edges; mutate through the builder's parent editor methods. */
		readonly children: readonly AnyRealFormNode[];
		/** Defaults to 'and' if unset */
		combine?: QueryCombineMode;
		/**
		 * Optional query contributions keyed by direct child ID and applied while that
		 * child is selected. This provisions semantic tabs such as "newspapers"
		 * adding an implicit filter without attaching parent-specific behavior to the
		 * child node itself.
		 */
		readonly activeChildOutputProducers?: Readonly<Record<string, FormOutputProducer>>;
	};
export type RealContainerNode<Extra, C extends AnyVueComponent> = BaseContainerNode & Extra & { readonly component: C };

// Form boundary - specialization of container
// ==========================================================================================================================

export type BaseFormNode = Omit<BaseContainerNode, 'kind' | 'combine'> & {
	readonly kind: 'form';
	readonly target: AnyFormTarget;
};
export type RealFormNode<Extra, C extends AnyVueComponent> = BaseFormNode & Extra & { readonly component: C };

export type ImplicitContainerComponentProps = Omit<BaseNode & ContainerBehavior & ContainerPresentation, 'style'> & {
	/** Vue may normalize an inline CSS string while forwarding component props. */
	style?: StyleValue;
	kind: BaseContainerNode['kind'] | BaseFormNode['kind'];
	children: Array<{ is: AnyVueComponent; props: any }>;
	hideTitle?: boolean;
};

// Field
// ==========================================================================================================================

export type BaseFieldNode = BaseNode &
	FieldPresentation & {
		readonly kind: 'field';
	};
export type RealFieldNode<Extra, C extends AnyVueComponent> = BaseFieldNode &
	Extra & {
		readonly controller: FieldController<string, unknown, object>;
		readonly component: C;
	};

// View
// ==========================================================================================================================

export type BaseViewNode = BaseNode & {
	readonly kind: 'view';
};
export type RealViewNode<Extra, C extends AnyVueComponent> = BaseViewNode & Extra & { readonly component: C };

export type AnyBaseFormNode = BaseContainerNode | BaseFormNode | BaseFieldNode | BaseViewNode;
export type AnyRealFormNode = RealContainerNode<unknown, any> | RealFormNode<unknown, any> | RealFieldNode<unknown, any> | RealViewNode<unknown, any>;
export type ContainerNode = RealContainerNode<unknown, any>;
export type FormBoundaryNode = RealFormNode<unknown, any>;
export type FormContainerLikeNode = ContainerNode | FormBoundaryNode;

export type FormFieldNode = RealFieldNode<unknown, any>;
type FormViewNode = RealViewNode<unknown, any>;
export type FormNode = FormContainerLikeNode | FormFieldNode | FormViewNode;

export type NodeKindMap = {
	container: ContainerNode;
	form: FormBoundaryNode;
	field: FormFieldNode;
	view: FormViewNode;
};
export type NodeKind = FormNodeKind;
