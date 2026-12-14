import { searchFormIds as ids } from '@/customization-api/shared/form/ids';
import {
	CollocationPatternField,
	CollocateField,
	CollocationContextField,
	SelectField,
	WithinField,
	ToggleField,
	keywordController,
	collocateController,
	collocationContextController,
	collocationAnnotationController,
	collocationSensitivityController,
	collocationWithinController,
	type FormBuilder,
	type CollocationPatternOptions,
	type WithinFieldOption,
	createFormFieldNode,
} from '@/features/form';

import CollocationSection from '@/features/form/ui/CollocationSection.vue';
import ContainerRenderer from '@/features/form/ui/ContainerRenderer.vue';

export function createCollocationControls(
	builder: FormBuilder,
	pattern: CollocationPatternOptions,
	withinOptions: WithinFieldOption[],
	sentenceElement: string | null | undefined,
	sortWithinOptions = false,
) {
	const { translate } = builder.context;
	const keyword = createFormFieldNode(ids.collocationsField('keyword'), keywordController, CollocationPatternField, {
		...pattern,
		description: () => translate.$t('collocations.keywordPatternHelp'),
	});
	const collocate = createFormFieldNode(ids.collocationsField('collocate'), collocateController, CollocateField, pattern);
	const context = createFormFieldNode(ids.collocationsField('context'), collocationContextController, CollocationContextField, {});
	const annotation = createFormFieldNode(ids.collocationsField('annotation'), collocationAnnotationController, SelectField, {
		options: pattern.annotationOptions,
		defaultAnnotation: pattern.options.defaultAnnotationId,
		displayName: () => translate.$t('collocations.annotation'),
		hideEmpty: true,
		layout: 'horizontal',
	});
	const within =
		withinOptions.length > 1
			? createFormFieldNode(ids.collocationsField('within'), collocationWithinController, WithinField, {
					options: withinOptions.map(({ value, label, title }) => ({ value, label, title })),
					sortOptions: sortWithinOptions,
					layout: 'horizontal',
					defaultElement: sentenceElement && withinOptions.some(option => option.value === sentenceElement) ? sentenceElement : null,
				})
			: null;
	const sensitivity = createFormFieldNode(ids.collocationsField('sensitive'), collocationSensitivityController, ToggleField, {
		displayName: () => translate.$t('collocations.sensitive'),
	});

	return builder
		.newContainer(ids.collocationsControls(), ContainerRenderer, { style: 'max-width: 900px' })
		.addChildren(
			builder.newContainer(ids.collocationsGroup('keyword'), CollocationSection, { title: () => translate.$t('collocations.sections.keyword') }).addChildren(keyword),
			builder.newContainer(ids.collocationsGroup('collocate'), CollocationSection, { title: () => translate.$t('collocations.sections.collocate') }).addChildren(collocate),
			builder.newContainer(ids.collocationsGroup('context'), CollocationSection, { title: () => translate.$t('collocations.sections.context') }).addChildren(context, within, annotation, sensitivity),
		);
}
