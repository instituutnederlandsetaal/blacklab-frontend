import type { AxiosError } from 'axios';
import axios from 'axios';

import { isBLError } from '@/types/blacklabtypes';

import { ApiError } from '@/shared/http/error';

const MAX_RESPONSE_DIAGNOSTIC_LENGTH = 2000;
const MAX_RESPONSE_PREVIEW_LENGTH = 240;

function responseText(data: unknown): string {
	let text: string;
	if (typeof data === 'string') text = data;
	else {
		try {
			text = JSON.stringify(data);
		} catch {
			text = String(data);
		}
	}
	return text.length > MAX_RESPONSE_DIAGNOSTIC_LENGTH ? `${text.slice(0, MAX_RESPONSE_DIAGNOSTIC_LENGTH)}…` : text;
}

function responsePreview(data: unknown): string {
	const plainText = responseText(data)
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return plainText.length > MAX_RESPONSE_PREVIEW_LENGTH ? `${plainText.slice(0, MAX_RESPONSE_PREVIEW_LENGTH)}…` : plainText;
}

/**
 * Maps network error and blacklab error to ApiError.
 * For use with axios. Always returns a rejected promise containing the error.
 */
export async function handleError(error: AxiosError): Promise<never> {
	if (axios.isCancel(error)) {
		// is a cancelled request, message containing details
		return Promise.reject(ApiError.CANCELLED);
	}

	const response = error.response;
	if (!response) {
		let url: string;
		try {
			url = new URL(error.config?.url || '', new URL(error.config?.baseURL || '').toString()).toString();
		} catch {
			url = [error.config?.baseURL || '', error.config?.url].join('');
		}

		return Promise.reject(new ApiError(error.message, 'Could not connect to server at ' + url, 'Server Offline', undefined));
	}

	// Something else is going on, assume it's a blacklab-server error
	const contentType = String(response.headers['content-type'] || '');
	if (isBLError(response.data)) {
		const diagnostics = [response.data.error.code, response.data.error.message, response.data.error.stackTrace ? `Stack Trace:\n${response.data.error.stackTrace}` : undefined]
			.filter(Boolean)
			.join('\n');
		return Promise.reject(new ApiError(response.data.error.code, response.data.error.message, response.statusText, response.status, diagnostics));
	} else if (contentType.match(/xml/i) && typeof response.data === 'string' && response.data.length) {
		try {
			const text = response.data;
			const xml = new DOMParser().parseFromString(text, 'application/xml');

			/* blacklab errors in xml format look like this:
			<error>
				<code>PATT_SYNTAX_ERROR</code>
				<message>Syntax error in CorpusQL pattern (JSON parse failed as well): Error parsing query: Encountered "<EOF>" at line 1, column 9. Was expecting one of: ":" ... ":" ... </message>
				<!-- sometimes there's a stack trace (if we're in the debug list, usually localhost ip) -->
				<stackTrace>...</stackTrace>
			</error>
			*/
			const code = xml.querySelector('code');
			const message = xml.querySelector('message');
			const stackTrace = xml.querySelector('stackTrace');

			if (code && message) {
				const diagnostics = [code.textContent, message.textContent, stackTrace ? `Stack Trace:\n${stackTrace.textContent}` : undefined].filter(Boolean).join('\n');
				return Promise.reject(new ApiError(code.textContent!, message.textContent!, response.statusText, response.status, diagnostics));
			} else {
				return Promise.reject(
					new ApiError(`Server returned an error (${response.statusText}) at: ${response.config.url}`, responsePreview(xml.textContent || response.data), response.statusText, response.status),
				);
			}
		} catch {
			// failed to parse xml but response indicated it was xml... Return the raw text instead.
			return Promise.reject(new ApiError(`Server returned an error (${response.statusText}) at: ${response.config.url}`, responsePreview(response.data), response.statusText, response.status));
		}
	} else {
		const diagnostics = responseText(response.data);
		const malformedJson = /json/i.test(contentType) && typeof response.data === 'string';
		const preview = responsePreview(response.data);
		const message = malformedJson ? 'The server returned malformed JSON, so the results could not be read.' : `The server returned an unexpected response${preview ? `: ${preview}` : '.'}`;
		return Promise.reject(new ApiError(`Server returned an unexpected error at: ${response.config.url}`, message, response.statusText, response.status, diagnostics));
	}
}
