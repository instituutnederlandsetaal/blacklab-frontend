import type { InjectionKey, ShallowRef } from 'vue';

import type { QueryHistory } from '@/pages/search/history/query-history-store';
import type { ResultsState } from '@/pages/search/model/results/results-state';

export type InspectedSearch = { results: ResultsState; history: QueryHistory };

export const inspectedSearchKey: InjectionKey<ShallowRef<InspectedSearch | undefined>> = Symbol('inspected search');
