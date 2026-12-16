export type DateValue = {
	d: string;
	m: string;
	y: string;
};

type DateBoundary = DateValue | Date | string;

export const DateUtils = {
	/** Empty dates and partial dates down to the year are valid. Bounds constrain the year inclusively. */
	isValidDateValue({ y, m, d }: DateValue, min?: DateBoundary, max?: DateBoundary): boolean {
		if (!y && !m && !d) return true;
		const lower = this.normalizeBoundaryDate(min);
		const upper = this.normalizeBoundaryDate(max);
		if (!/^\d{1,4}$/.test(y) || (lower && Number(y) < Number(lower.y)) || (upper && Number(y) > Number(upper.y))) return false;
		if (!m) return !d;
		if (!/^\d{1,2}$/.test(m) || Number(m) < 1 || Number(m) > 12) return false;
		return !d || (/^\d{1,2}$/.test(d) && Number(d) >= 1 && Number(d) <= this.daysInMonth(y, m));
	},
	daysInMonth(year: string, month: string): number {
		return new Date(Number(year), Number(month), 0).getDate();
	},
	/**
	 * Return the date as a string in the format YYYYMMDD,
	 * Missing or malformed month/day strings use the earliest or latest boundary depending on the mode.
	 * Numeric calendar values must already have been validated by the caller.
	 * Null dates or dates with invalid years return an empty string.
	 * Works for years in the range 0000-9999.
	 */
	dateValueToString(date: DateValue | null | undefined, mode: 'start' | 'end'): string {
		if (!date) return '';
		let { y, m, d } = date;
		if (!y.length || !y.match(/^[0-9]{1,4}$/)) return '';
		if (!m.length || !m.match(/^[0-9]{1,2}$/)) m = mode === 'start' ? '1' : '12';
		if (!d.length || !d.match(/^[0-9]{1,2}$/)) d = mode === 'start' ? '1' : this.daysInMonth(y, m).toString();
		return `${y.padStart(4, '0')}${m.padStart(2, '0')}${d.padStart(2, '0')}`;
	},
	dateValueToDisplayString(date: DateValue | null | undefined): string {
		if (!date) return '';
		const { y, m, d } = date;
		return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
	},
	normalizeBoundaryDate(date?: DateBoundary): DateValue | null {
		if (!date) return null;
		if (date instanceof Date) return this.dateToValue(date);
		if (typeof date === 'string') {
			const match = date.match(/([\d]{4})-?([\d]{2})-?([\d]{2})/);
			if (!match) return null;
			const [, y, m, d] = match;
			return { y, m, d };
		}
		return date;
	},
	dateToValue(date: Date): DateValue {
		return {
			y: date.getFullYear().toString().padStart(4, '0'),
			m: (date.getMonth() + 1).toString().padStart(2, '0'),
			d: date.getDate().toString().padStart(2, '0'),
		};
	},
};
