// Group rapid edits into one undo step while preserving the previous text.
(function() {
	const MAX_STATES = 50;
	let undoStack = [];
	let redoStack = [];
	let timer;
	let lastText = '';
	let pendingText = '';

	function commitPending() {
		clearTimeout(timer);
		if (pendingText !== lastText) {
			undoStack.push(lastText);
			if (undoStack.length > MAX_STATES) undoStack.shift();
			lastText = pendingText;
			redoStack = [];
		}
	}

	const undoRedo = {
		undo(current) {
			commitPending();
			if (!undoStack.length) return current;
			redoStack.push(current);
			return lastText = undoStack.pop();
		},
		redo(current) {
			if (!redoStack.length) return current;
			undoStack.push(current);
			return lastText = redoStack.pop();
		},
		clear(text) {
			clearTimeout(timer);
			undoStack = [];
			redoStack = [];
			lastText = pendingText = text == null ? '' : text;
		},
		pushSnapshot(text) {
			pendingText = text;
			clearTimeout(timer);
			timer = setTimeout(commitPending, 500);
		}
	};

	$(document).ready(function() {
		const $textArea = $('#textArea');
		undoRedo.clear($textArea.val());
		shortcuts.addBindings({
			'Ctrl+Z': function() {
				const current = $textArea.val();
				const previous = undoRedo.undo(current);
				if (previous !== current) $textArea.val(previous).trigger('input');
			},
			'Ctrl+Shift+Z': function() {
				const current = $textArea.val();
				const next = undoRedo.redo(current);
				if (next !== current) $textArea.val(next).trigger('input');
			}
		});
		$textArea.on('input', function() { undoRedo.pushSnapshot($textArea.val()); });

		const originalFileNew = appFunctions.fileNew;
		appFunctions.fileNew = function() {
			originalFileNew.call(appFunctions);
			undoRedo.clear($textArea.val());
		};
	});

	window.undoRedo = undoRedo;
}());
