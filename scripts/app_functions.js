// A library of various functions that can be called by the app.
appFunctions = (function() {
	return {
		fileNew() {
			if (!unsavedChanges.confirmContinue()) { return; }
			documentManager.loadDocument(documentManager.create(
				settings.getDefaultValue("documentTitle"),
				settings.getDefaultValue("documentContent")
			));
			if (window.recentFiles) recentFiles.add(documentManager.getCurrent());
		},
		fileOpen() {
			if (!unsavedChanges.confirmContinue()) { return; }
			fileImport.chooseFile();
		},
		fileSave() {
			const content = $("#textArea").val();
			const title = documentTitle.getTitle();
			fileExport.saveFile(content, title, ".txt");
			unsavedChanges.setHasChanges(false);
			documentManager.updateTitle(title);
			documentManager.updateText(content);
			if (window.recentFiles) recentFiles.add(documentManager.getCurrent());
		},
		fileRename() {
			documentTitle.focus();
		},
		filePreferences() {
			$("#settings-modal").addClass("active");
		}
	};
}());
