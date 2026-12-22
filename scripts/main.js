(function() {
    if (/Mobi/.test(navigator.userAgent)) {
        alert("The website doesn't currently work very well in mobile browsers, so it's recommended that you use a computer. Sorry about that!")
    }

    $(document).ready(function() {
        documentTitle.setTitle(settings.getSetting("documentTitle"));

        $(window).on("beforeunload", function(event) {
            if (unsavedChanges.getHasChanges()) {
                const message = "You have unsaved changes. Are you sure you want to leave without saving?";
                if (event) { event.returnValue = message; }
                return message;
            }
            return;
        });

        $(document).on("keydown", shortcuts.handleKeypress);
        const bindings = {
            "Ctrl+N": appFunctions.fileNew,
            "Ctrl+O": appFunctions.fileOpen,
            "Ctrl+S": appFunctions.fileSave
        };
        shortcuts.addBindings(bindings);

        $("#modal-settings-save").on("click", function() {
            $(".modal").removeClass("active");
        });

        $("#textArea").val(settings.getSetting("documentContent"));
        mindmap.render();

        function updateMindMap() {
            const value = $("#textArea").val();
            unsavedChanges.setHasChanges(true);
            settings.setSetting("documentContent", value);
            mindmap.render();
        }

        editorInput.install($("#textArea")[0]);

        $('#textArea').on("input propertychange", updateMindMap);
        $('#textArea').on("keydown", function(e) {
            unsavedChanges.setHasChanges(true);
        });
    });
}());
