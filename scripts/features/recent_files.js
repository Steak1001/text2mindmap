// Recent documents are keyed by stable document ID, never by their display title.
(function() {
	const store = window.recentDocumentStore;

	const recentFiles = {
		getList: store.getList,
		add(document) {
			store.add(document);
			updateMenu();
		},
		load: store.load,
		remove(id) { store.remove(id); updateMenu(); }
	};

	function updateMenu() {
		const menu = document.getElementById('recent-files-menu');
		if (!menu) return;
		menu.replaceChildren();
		menu.classList.remove('has-recent-files');
		const list = recentFiles.getList();
		if (!list.length) {
			const empty = document.createElement('span');
			empty.className = 'recent-files-empty';
			empty.textContent = 'No recent files';
			menu.append(empty);
			return;
		}
		list.forEach(item => {
			const link = document.createElement('a');
			link.href = '#';
			link.className = 'recent-file-item';
			link.dataset.id = item.id;
			link.textContent = item.title;
			menu.append(link);
		});
		menu.classList.add('has-recent-files');
	}

	$(document).ready(function() {
		updateMenu();
		$(document).on('click', '.recent-file-item', function(event) {
			event.preventDefault();
			if (unsavedChanges.getHasChanges() && !confirm('You have unsaved changes. Do you want to discard them?')) return;
			const documentToLoad = recentFiles.load(this.dataset.id);
			if (documentToLoad) documentManager.loadDocument(documentToLoad);
		});
	});

	window.recentFiles = recentFiles;
}());
