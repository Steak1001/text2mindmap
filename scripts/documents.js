// Document state and loading shared by New, Open, and Recent Files.
(function(root, factory) {
	const api = factory();
	if (typeof module !== 'undefined' && module.exports) module.exports = api;
	if (root) root.documentManager = api.createDocumentManager({
		storage: root.localStorage,
		getLegacy: key => root.settings.getSetting(key),
		setLegacy: (key, value) => root.settings.setSetting(key, value),
		applyDocument(document) {
			root.documentTitle.setTitle(document.title);
			root.$('#textArea').val(document.text);
			root.mindmap.setDocument(document);
			root.mindmap.render();
			root.unsavedChanges.setHasChanges(false);
		},
		clearHistory(text) { if (root.undoRedo) root.undoRedo.clear(text); }
	});
}(typeof window !== 'undefined' ? window : null, function() {
	const ACTIVE_KEY = 'text2mindmap_active_document';

	function createId() {
		return typeof crypto !== 'undefined' && crypto.randomUUID
			? crypto.randomUUID()
			: `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
	}

	function createDocument(title, text, id) {
		return { id: id || createId(), title: title || 'Untitled Document', text: text || '', positions: {}, collapsed: {}, nodeIds: [], nextNodeId: 1, updatedAt: Date.now() };
	}

	function normalize(document) {
		const source = document && typeof document === 'object' ? document : {};
		return {
			id: typeof source.id === 'string' && source.id ? source.id : createId(),
			title: typeof source.title === 'string' && source.title ? source.title : 'Untitled Document',
			text: typeof source.text === 'string' ? source.text : (typeof source.content === 'string' ? source.content : ''),
			positions: source.positions && typeof source.positions === 'object' && !Array.isArray(source.positions) ? source.positions : {},
			collapsed: source.collapsed && typeof source.collapsed === 'object' ? source.collapsed : {},
			nodeIds: Array.isArray(source.nodeIds) ? source.nodeIds : [],
			nextNodeId: Math.max(1, Number(source.nextNodeId) || 1),
			updatedAt: Number(source.updatedAt) || Date.now()
		};
	}

	function createDocumentManager(dependencies) {
		let current = null;
		let persistTimer = null;

		function persist() {
			clearTimeout(persistTimer);
			persistTimer = null;
			if (!current) return;
			current.updatedAt = Date.now();
			try { dependencies.storage.setItem(ACTIVE_KEY, JSON.stringify(current)); } catch (error) {}
		}
		function deferPersist() {
			clearTimeout(persistTimer);
			persistTimer = setTimeout(persist, 200);
		}

		return {
			initialize() {
				if (current) return current;
				let stored = null;
				try { stored = JSON.parse(dependencies.storage.getItem(ACTIVE_KEY)); } catch (error) {}
				current = stored ? normalize(stored) : createDocument(
					dependencies.getLegacy('documentTitle'),
					dependencies.getLegacy('documentContent')
				);
				return current;
			},
			create: createDocument,
			getCurrent() { return current || this.initialize(); },
			loadDocument(document) {
				clearTimeout(persistTimer);
				persistTimer = null;
				current = normalize(document);
				dependencies.setLegacy('documentTitle', current.title);
				dependencies.setLegacy('documentContent', current.text);
				persist();
				if (dependencies.clearHistory) dependencies.clearHistory(current.text);
				dependencies.applyDocument(current);
				return current;
			},
			updateText(text) {
				this.getCurrent().text = String(text);
				deferPersist();
			},
			updateTitle(title) {
				this.getCurrent().title = String(title || 'Untitled Document');
				dependencies.setLegacy('documentTitle', current.title);
				persist();
			},
			updatePositions(positions) {
				this.getCurrent().positions = positions && typeof positions === 'object' ? positions : {};
				persist();
			},
			updateCollapsed(collapsed) {
				this.getCurrent().collapsed = collapsed && typeof collapsed === 'object' ? collapsed : {};
				persist();
			},
			updateNodeIds(nodeIds, nextNodeId) {
				this.getCurrent().nodeIds = Array.isArray(nodeIds) ? nodeIds : [];
				this.getCurrent().nextNodeId = Math.max(1, Number(nextNodeId) || 1);
				deferPersist();
			},
			persistNow() { persist(); },
			storageKey: ACTIVE_KEY
		};
	}

	return { createDocument, createDocumentManager };
}));
