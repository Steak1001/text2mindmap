// Indentation and line continuation for the tab-indented outline editor.
(function() {
	function lineStartAt(value, position) {
		return position <= 0 ? 0 : value.lastIndexOf('\n', position - 1) + 1;
	}

	function notifyInput(textarea) {
		textarea.dispatchEvent(new Event('input', { bubbles: true }));
	}

	function indentSelectedLines(textarea, unindent) {
		const value = textarea.value;
		const start = textarea.selectionStart;
		const end = textarea.selectionEnd;
		const firstLineStart = lineStartAt(value, start);
		const lastSelectedPosition = end > start && value.charAt(end - 1) === '\n' ? end - 1 : end;
		const lastLineStart = lineStartAt(value, lastSelectedPosition);
		const blockEndIndex = value.indexOf('\n', lastLineStart);
		const blockEnd = blockEndIndex === -1 ? value.length : blockEndIndex;
		const block = value.slice(firstLineStart, blockEnd).split('\n');
		const removed = [];

		const updated = block.map(line => {
			if (!unindent) {
				removed.push(0);
				return '\t' + line;
			}
			const prefix = line.match(/^(\t| {1,4})/);
			const count = prefix ? prefix[0].length : 0;
			removed.push(count);
			return prefix ? line.slice(count) : line;
		});
		if (unindent && removed.every(count => count === 0)) return;

		textarea.value = value.slice(0, firstLineStart) + updated.join('\n') + value.slice(blockEnd);
		const firstRemoved = removed[0] || 0;
		const totalRemoved = removed.reduce((sum, count) => sum + count, 0);
		textarea.setSelectionRange(
			unindent ? Math.max(firstLineStart, start - firstRemoved) : start + 1,
			unindent ? Math.max(firstLineStart, end - totalRemoved) : end + updated.length
		);
		notifyInput(textarea);
	}

	function handleKeydown(event) {
		const textarea = event.currentTarget;
		if (event.key === 'Tab') {
			event.preventDefault();
			indentSelectedLines(textarea, event.shiftKey);
			return;
		}
		if (event.key !== 'Enter') return;
		event.preventDefault();
		const value = textarea.value;
		const start = textarea.selectionStart;
		const end = textarea.selectionEnd;
		const lineStart = lineStartAt(value, start);
		const lineBreak = value.indexOf('\n', lineStart);
		const currentLine = value.slice(lineStart, lineBreak === -1 ? value.length : lineBreak);
		const indentation = (currentLine.match(/^[\t ]*/) || [''])[0];
		const insertion = '\n' + indentation;
		textarea.value = value.slice(0, start) + insertion + value.slice(end);
		const cursor = start + insertion.length;
		textarea.setSelectionRange(cursor, cursor);
		notifyInput(textarea);
	}

	window.editorInput = {
		install(textarea) {
			textarea.addEventListener('keydown', handleKeydown);
		}
	};
}());
