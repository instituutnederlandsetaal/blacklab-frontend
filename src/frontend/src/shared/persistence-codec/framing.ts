export function codecError(message: string): never {
	throw new Error(message);
}

export function validateKey(key: string, label: string): void {
	if (!key) codecError(`${label} cannot be empty.`);
	if (/[\\;=:,{}]/.test(key)) codecError(`${label} '${key}' contains a reserved persistence character.`);
}

export function escapeBoundary(value: string, reserved: string): string {
	let output = '';
	for (const char of value) output += char === '\\' || reserved.includes(char) ? `\\${char}` : char;
	return output;
}

export function splitBoundary(value: string, separator: string): string[] {
	// Separators inside escaped values or brace-framed child codecs are data, not
	// boundaries belonging to the current codec.
	const parts: string[] = [];
	let current = '';
	let depth = 0;
	for (let index = 0; index < value.length; index += 1) {
		const char = value[index];
		if (char === '\\') {
			if (index + 1 >= value.length) codecError('Persisted value ends with an incomplete escape.');
			current += char + value[++index];
		} else if (char === '{') {
			depth += 1;
			current += char;
		} else if (char === '}') {
			if (depth === 0) codecError('Persisted value contains an unmatched closing brace.');
			depth -= 1;
			current += char;
		} else if (char === separator && depth === 0) {
			parts.push(current);
			current = '';
		} else {
			current += char;
		}
	}
	if (depth !== 0) codecError('Persisted value contains an unclosed structured value.');
	parts.push(current);
	return parts;
}

export function findBoundary(value: string, separator: string): number {
	let depth = 0;
	for (let index = 0; index < value.length; index += 1) {
		if (value[index] === '\\') {
			if (index + 1 >= value.length) codecError('Persisted value ends with an incomplete escape.');
			index += 1;
		} else if (value[index] === '{') {
			depth += 1;
		} else if (value[index] === '}') {
			if (depth === 0) codecError('Persisted value contains an unmatched closing brace.');
			depth -= 1;
		} else if (value[index] === separator && depth === 0) {
			return index;
		}
	}
	if (depth !== 0) codecError('Persisted value contains an unclosed structured value.');
	return -1;
}

export function unescapeBoundary(value: string, reserved: string): string {
	let output = '';
	for (let index = 0; index < value.length; index += 1) {
		const char = value[index];
		if (char !== '\\') {
			if (reserved.includes(char)) codecError(`Persisted value contains unescaped reserved character '${char}'.`);
			output += char;
			continue;
		}
		const escaped = value[++index];
		if (escaped == null) codecError('Persisted value ends with an incomplete escape.');
		if (escaped !== '\\' && !reserved.includes(escaped)) codecError(`Persisted value contains invalid escape '\\${escaped}'.`);
		output += escaped;
	}
	return output;
}
