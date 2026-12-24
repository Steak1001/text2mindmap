// Share a document without a server by putting its compressed text in the URL hash.
(function() {
	function toBase64Url(bytes) {
		let binary = '';
		bytes.forEach(byte => { binary += String.fromCharCode(byte); });
		return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	}
	function fromBase64Url(value) {
		const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
		const binary = atob(base64 + '='.repeat((4 - base64.length % 4) % 4));
		return Uint8Array.from(binary, char => char.charCodeAt(0));
	}
	async function transform(bytes, mode) {
		const Stream = mode === 'compress' ? window.CompressionStream : window.DecompressionStream;
		if (!Stream) return null;
		const stream = new Blob([bytes]).stream().pipeThrough(new Stream('gzip'));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	}
	async function makeShareURL() {
		const current = documentManager.getCurrent();
		const bytes = new TextEncoder().encode(JSON.stringify({ title: current.title, text: current.text }));
		const compressed = await transform(bytes, 'compress');
		const payload = compressed ? `g.${toBase64Url(compressed)}` : `u.${toBase64Url(bytes)}`;
		const url = new URL(window.location.href);
		url.hash = `share=${payload}`;
		return url.toString();
	}
	async function readSharedURL() {
		const match = window.location.hash.match(/^#share=([gu])\.([\w-]+)$/);
		if (!match) return;
		try {
			const bytes = fromBase64Url(match[2]);
			const decoded = match[1] === 'g' ? await transform(bytes, 'decompress') : bytes;
			if (!decoded) return;
			const shared = JSON.parse(new TextDecoder().decode(decoded));
			if (typeof shared.text === 'string') {
				documentManager.loadDocument(documentManager.create(shared.title || 'Shared mind map', shared.text));
				history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
			}
		} catch (error) { console.warn('This share link could not be opened.', error); }
	}

	window.shareDocument = async function() {
		try {
			const url = await makeShareURL();
			await navigator.clipboard.writeText(url);
			const button = document.getElementById('share-link');
			if (button) {
				const label = button.title || 'Copy share link';
				button.title = 'Share link copied';
				setTimeout(() => { button.title = label; }, 1800);
			}
		} catch (error) { alert('Could not copy the share link. Open this site over HTTPS and allow clipboard access.'); }
	};

	$(document).ready(readSharedURL);
}());
