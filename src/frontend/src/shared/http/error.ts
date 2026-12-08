export class ApiError extends Error {
	/** Full technical details, if available, for expandable diagnostics. */
	public readonly diagnostics: string | undefined;

	public static CANCELLED = new ApiError('Request Cancelled', 'The request was cancelled by the user.', 'Cancelled', -1);

	constructor(
		public readonly title: string,
		public readonly message: string,
		/** Message representing the httpCode, like "Not Found" for 404 */
		public readonly statusText: string,
		/** Http code, -1 if generic network error, http code otherwise, or none if no network error at all. */
		public readonly httpCode: number | undefined,
		diagnostics?: string,
	) {
		super(message);
		this.diagnostics = diagnostics;
	}

	get isCancelledRequest() {
		return this === ApiError.CANCELLED;
	}

	public static wrap(error: any): ApiError {
		if (error instanceof ApiError) return error;
		if (error instanceof Error) return new ApiError('Unknown Error', `${error.message}`, 'Error', undefined);
		return new ApiError(error?.title ?? 'Unknown Error', error?.message ?? `${JSON.stringify(error)}`, error?.statusText ?? 'Error', error?.httpCode ?? undefined, error?.diagnostics);
	}
}
