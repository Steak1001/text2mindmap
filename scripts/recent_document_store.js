// Small storage adapter for recent documents; display titles are never identifiers.
(function(root, factory) {
	const api = factory();
	if (typeof module !== 'undefined' && module.exports) module.exports = api;
	if (root) root.recentDocumentStore = api.createRecentDocumentStore(root.localStorage);
}(typeof window !== 'undefined' ? window : null, function() {
	const STORAGE_KEY = 'text2mindmap_recent_files';

	function createId() {
		return `recent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
	}
	function normalize(item) {
		const source = item && typeof item === 'object' ? item : {};
		return {
			id: typeof source.id === 'string' && source.id ? source.id : createId(),
			title: typeof source.title === 'string' && source.title ? source.title : 'Untitled Document',
			text: typeof source.text === 'string' ? source.text : (typeof source.content === 'string' ? source.content : ''),
			positions: source.positions && typeof source.positions === 'object' ? source.positions : {},
			collapsed: source.collapsed && typeof source.collapsed === 'object' ? source.collapsed : {},
			nodeIds: Array.isArray(source.nodeIds) ? source.nodeIds : [],
			nextNodeId: Math.max(1, Number(source.nextNodeId) || 1),
			updatedAt: Number(source.updatedAt || source.timestamp) || Date.now()
		};
	}

	function createRecentDocumentStore(storage, maximum = 12) {
		function write(list) {
			try { storage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, maximum))); } catch (error) {}
		}
		function getList() {
			let raw;
			try { raw = JSON.parse(storage.getItem(STORAGE_KEY) || '[]'); } catch (error) { return []; }
			if (!Array.isArray(raw)) return [];
			const list = raw.map(normalize);
			if (raw.some((item, index) => !item || item.id !== list[index].id || item.text !== list[index].text)) write(list);
			return list;
		}
		return {
			getList,
			add(document) {
				if (!document || !document.id) return;
				const current = normalize({ ...document, updatedAt: Date.now() });
				write([current, ...getList().filter(item => item.id !== current.id)]);
			},
			load(id) { return getList().find(item => item.id === id) || null; },
			remove(id) { write(getList().filter(item => item.id !== id)); }
		};
	}

	return { createRecentDocumentStore, STORAGE_KEY };
}));
