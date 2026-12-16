import { searchFormIds as ids } from '@/customization-api/shared/form/ids';
import {
	CollocationPatternField,
	SelectField,
	CollocationContextField,
	CollocationGroupingField,
	WithinField,
	keywordController,
	collocateController,
	collocationContextController,
	collocationGroupingController,
	collocationScorerController,
	collocationWithinController,
	type FormBuilder,
	type CollocationPatternOptions,
	type WithinFieldOption,
	createFormFieldNode,
} from '@/features/form';
import { collocationScorerOptions } from '@/pages/search/model/collocation-scorers';
import { initialViewState } from '@/pages/search/model/results/results-state';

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
	const collocate = createFormFieldNode(ids.collocationsField('collocate'), collocateController, CollocationPatternField, {
		...pattern,
		description: () => translate.$t('collocations.singleTokenCollocateHelp'),
	});
	const context = createFormFieldNode(ids.collocationsField('context'), collocationContextController, CollocationContextField, {});
	const grouping = createFormFieldNode(ids.collocationsField('group'), collocationGroupingController, CollocationGroupingField, {
		options: pattern.annotationOptions,
		defaultAnnotation: pattern.defaultAnnotationId,
	});
	const scorer = createFormFieldNode(ids.collocationsField('scorer'), collocationScorerController, SelectField, {
		defaultValue: initialViewState.collocationScorer,
		displayName: () => translate.$t('collocations.scorer'),
		options: collocationScorerOptions(translate),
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

	return builder
		.newContainer(ids.collocationsControls(), ContainerRenderer, { style: 'max-width: 900px' })
		.addChildren(
			builder.newContainer(ids.collocationsGroup('keyword'), CollocationSection, { title: () => translate.$t('collocations.sections.keyword') }).addChildren(keyword),
			builder.newContainer(ids.collocationsGroup('collocate'), CollocationSection, { title: () => translate.$t('collocations.sections.collocate') }).addChildren(collocate, grouping),
			builder.newContainer(ids.collocationsGroup('context'), CollocationSection, { title: () => translate.$t('collocations.sections.context') }).addChildren(context, within, scorer),
		);
}
