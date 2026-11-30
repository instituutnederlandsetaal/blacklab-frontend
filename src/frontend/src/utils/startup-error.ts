export function showStartupError(error: unknown, mountSelector = '#vue-root') {
	const alert = document.createElement('div');
	alert.className = 'alert alert-danger';
	alert.setAttribute('role', 'alert');
	alert.textContent = error instanceof Error ? error.message : String(error);
	document.querySelector(mountSelector)?.prepend(alert);
}
