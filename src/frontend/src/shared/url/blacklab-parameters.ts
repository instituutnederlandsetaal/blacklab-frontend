import { createQueryReader } from './parameters';

export const { queryString, queryNumber } = createQueryReader({ patt: ['query'], searchfield: ['searchField', 'field'] });
