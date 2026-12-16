import { expect, test } from 'vitest';

import { DateUtils } from '@/shared/utils/date-utils';

test('date validation accepts empty dates and rejects missing or invalid components', () => {
	expect(DateUtils.isValidDateValue({ y: '', m: '', d: '' })).toBe(true);
	expect(DateUtils.isValidDateValue({ y: '', m: '2', d: '1' })).toBe(false);
	expect(DateUtils.isValidDateValue({ y: '2024', m: '', d: '1' })).toBe(false);
	expect(DateUtils.isValidDateValue({ y: '-1', m: '', d: '' })).toBe(false);
	expect(DateUtils.isValidDateValue({ y: '2023', m: '02', d: '29' })).toBe(false);
});

test('date validation applies inclusive year bounds across supported boundary formats', () => {
	const date = { y: '2024', m: '01', d: '' };
	expect(DateUtils.isValidDateValue(date, '2024-06-01', new Date(2024, 11, 31))).toBe(true);
	expect(DateUtils.isValidDateValue(date, { y: '2025', m: '', d: '' })).toBe(false);
	expect(DateUtils.isValidDateValue(date, undefined, '20231231')).toBe(false);
	expect(DateUtils.normalizeBoundaryDate('not-a-date')).toBeNull();
});

test('date formatting fills missing components at the requested boundary', () => {
	expect(DateUtils.dateValueToString(null, 'start')).toBe('');
	expect(DateUtils.dateValueToString({ y: 'bad', m: '', d: '' }, 'start')).toBe('');
	expect(DateUtils.dateValueToString({ y: '24', m: '', d: '' }, 'start')).toBe('00240101');
	expect(DateUtils.dateValueToString({ y: '2024', m: '02', d: '' }, 'end')).toBe('20240229');
	expect(DateUtils.dateValueToDisplayString(undefined)).toBe('');
});
