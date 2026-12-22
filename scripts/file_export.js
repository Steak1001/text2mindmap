// Save a file to the user's local drive.
fileExport = (function() {
	function saveFile(data, filename, extension, mimeType) {
	    const file = data instanceof Blob ? data : new Blob([data], { type: mimeType || "text/plain;charset=utf-8" });
	    const safeName = (String(filename || "mindmap").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "mindmap") + extension;
	    if (window.navigator.msSaveOrOpenBlob) {
	        window.navigator.msSaveOrOpenBlob(file, safeName);
	    } else {
	    	const url = URL.createObjectURL(file);
	    	const a = document.createElement("a");
	        a.href = url;
	        a.download = safeName;
	        document.body.appendChild(a);
	        a.click();
	        setTimeout(function() {
	            document.body.removeChild(a);
	            window.URL.revokeObjectURL(url);
	        }, 0);
	    }
	}
	return { saveFile };
}());
