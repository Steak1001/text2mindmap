// Save the renderer's vector scene directly; this remains editable and resolution independent.
(function() {
	function exportSVGFeature() {
		const svg = window.mindmap && mindmap.exportSVG();
		if (!svg) {
			alert('Nothing to export yet.');
			return;
		}
		fileExport.saveFile(svg, documentTitle.getTitle() || 'mindmap', '.svg', 'image/svg+xml');
	}

	window.exportSVGFeature = exportSVGFeature;
	$(document).ready(function() { shortcuts.addBinding('ctrl+e', exportSVGFeature); });
}());
