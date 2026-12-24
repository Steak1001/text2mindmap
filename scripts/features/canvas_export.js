// Canvas export: copy to clipboard as PNG, and export as PNG/JPG
(function() {
	function getCanvasElement() {
		return document.querySelector('#stageHolder canvas');
	}

	function getTitle() {
		return document.querySelector('.document-title-input').value || 'mindmap';
	}

	function getThemedCanvas(source) {
		const fullMap = window.mindmap && mindmap.createExportCanvas();
		if (fullMap) return fullMap;
		const output = document.createElement('canvas');
		output.width = source.width;
		output.height = source.height;
		const context = output.getContext('2d');
		const background = getComputedStyle(document.getElementById('stageHolder')).backgroundColor;
		context.fillStyle = background === 'rgba(0, 0, 0, 0)' ? '#ffffff' : background;
		context.fillRect(0, 0, output.width, output.height);
		context.drawImage(source, 0, 0);
		return output;
	}

	const canvasExport = {
		getThemedCanvas,
		copyToClipboard() {
			const canvas = window.mindmap && mindmap.createExportCanvas();
			if (!canvas) {
				alert('Canvas not found. Please render a mindmap first.');
				return;
			}

			if (!navigator.clipboard || !window.ClipboardItem) {
				alert('Image copy requires clipboard access in a secure browser context.');
				return;
			}
			getThemedCanvas(canvas).toBlob(function(blob) {
				if (!blob) return;
				const item = new ClipboardItem({ 'image/png': blob });
				navigator.clipboard.write([item]).then(() => {
					// Visual feedback
					const button = document.getElementById('copy-image-button');
					if (button) {
						const originalTitle = button.title;
						button.title = 'Image copied';
						setTimeout(() => {
							button.title = originalTitle;
						}, 2000);
					}
				}).catch(err => {
					alert('Failed to copy to clipboard: ' + err.message);
				});
			});
		},

		exportPNG() {
			const canvas = window.mindmap && mindmap.createExportCanvas();
			if (!canvas) {
				alert('Canvas not found. Please render a mindmap first.');
				return;
			}

			getThemedCanvas(canvas).toBlob(blob => blob && fileExport.saveFile(blob, getTitle(), '.png', 'image/png'), 'image/png');
		},

		exportJPG(quality = 0.9) {
			const canvas = window.mindmap && mindmap.createExportCanvas();
			if (!canvas) {
				alert('Canvas not found. Please render a mindmap first.');
				return;
			}

			getThemedCanvas(canvas).toBlob(blob => blob && fileExport.saveFile(blob, getTitle(), '.jpg', 'image/jpeg'), 'image/jpeg', quality);
		}
	};

	$(document).ready(function() {
		// Keyboard bindings
		shortcuts.addBindings({
			'Ctrl+Shift+C': canvasExport.copyToClipboard,
			'Ctrl+Shift+P': canvasExport.exportPNG
		});

		// Wire button clicks if they exist
		$(document).on('click', '#copy-image-button', function(e) {
			e.preventDefault();
			canvasExport.copyToClipboard();
		});

		$(document).on('click', '#file-export-png', function(e) {
			e.preventDefault();
			canvasExport.exportPNG();
		});

		$(document).on('click', '#file-export-jpg', function(e) {
			e.preventDefault();
			canvasExport.exportJPG();
		});
	});

	// Export for testing/debugging
	window.canvasExport = canvasExport;
}());
