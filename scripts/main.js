(function() {
    if (/Mobi/.test(navigator.userAgent)) {
        alert("The website doesn't currently work very well in mobile browsers, so it's recommended that you use a computer. Sorry about that!")
    }

    $(document).ready(function() {
        documentManager.loadDocument(documentManager.initialize());

        $(window).on("beforeunload", function(event) {
            documentManager.persistNow();
            if (unsavedChanges.getHasChanges()) {
                const message = "You have unsaved changes. Are you sure you want to leave without saving?";
                if (event) { event.returnValue = message; }
                return message;
            }
            return;
        });

        $(document).on("keydown", shortcuts.handleKeypress);
        const bindings = {
            "Ctrl+Alt+N": appFunctions.fileNew,
            "Ctrl+O": appFunctions.fileOpen,
            "Ctrl+S": appFunctions.fileSave
        };
        shortcuts.addBindings(bindings);

        $("#modal-settings-save").on("click", function() {
            $(".modal").removeClass("active");
        });

        function updateMindMap() {
            const value = $("#textArea").val();
            unsavedChanges.setHasChanges(true);
            documentManager.updateText(value);
            mindmap.render();
            clearTimeout(window.recentDocumentTimer);
            window.recentDocumentTimer = setTimeout(() => {
                if (window.recentFiles) recentFiles.add(documentManager.getCurrent());
            }, 500);
        }

        editorInput.install($("#textArea")[0]);

        $('#textArea').on("input propertychange", updateMindMap);

		$('.document-title-input').on('change blur', function() {
			if (window.recentFiles) recentFiles.add(documentManager.getCurrent());
        });
    });
}());
