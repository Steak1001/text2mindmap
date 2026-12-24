// Assign document-scoped IDs to parsed nodes, carrying them through line edits.
(function(root, factory) {
	const api = factory();
	if (typeof module !== 'undefined' && module.exports) module.exports = api;
	if (root) root.nodeIdentity = api;
}(typeof window !== 'undefined' ? window : null, function() {
	function lineOf(node) {
		return typeof node.sourceLine === 'string' ? node.sourceLine : (typeof node.line === 'string' ? node.line : node.label || '');
	}
	function parentIdOf(node) { return node.parent ? node.parent.id : (node.parentId || null); }
	function signature(node) { return `${node.level || 0}\u0000${lineOf(node)}`; }

	function lcsMatches(oldNodes, newNodes) {
		const oldLength = oldNodes.length, newLength = newNodes.length;
		if (oldLength * newLength > 4_000_000) {
			const queues = new Map();
			oldNodes.forEach((node, index) => {
				const key = signature(node);
				if (!queues.has(key)) queues.set(key, []);
				queues.get(key).push(index);
			});
			const matches = [];
			let last = -1;
			newNodes.forEach((node, nextIndex) => {
				const queue = queues.get(signature(node));
				if (!queue) return;
				const oldIndex = queue.find(index => index > last);
				if (oldIndex !== undefined) { matches.push([oldIndex, nextIndex]); last = oldIndex; }
			});
			return matches;
		}
		const rows = Array.from({ length: oldLength + 1 }, () => new Uint32Array(newLength + 1));
		for (let oldIndex = oldLength - 1; oldIndex >= 0; oldIndex--) {
			for (let nextIndex = newLength - 1; nextIndex >= 0; nextIndex--) {
				rows[oldIndex][nextIndex] = signature(oldNodes[oldIndex]) === signature(newNodes[nextIndex])
					? rows[oldIndex + 1][nextIndex + 1] + 1
					: Math.max(rows[oldIndex + 1][nextIndex], rows[oldIndex][nextIndex + 1]);
			}
		}
		const matches = [];
		let oldIndex = 0, nextIndex = 0;
		while (oldIndex < oldLength && nextIndex < newLength) {
			if (signature(oldNodes[oldIndex]) === signature(newNodes[nextIndex])) {
				matches.push([oldIndex++, nextIndex++]);
			} else if (rows[oldIndex + 1][nextIndex] >= rows[oldIndex][nextIndex + 1]) oldIndex++;
			else nextIndex++;
		}
		return matches;
	}

	function assignStableNodeIds(previousNodes, nextNodes, nextId = 1) {
		const oldNodes = Array.isArray(previousNodes) ? previousNodes : [];
		const usedOld = new Set();
		const usedNext = new Set();
		const oldForNext = new Map();
		let matches = null;
		if (oldNodes.length === nextNodes.length) {
			const changedAtSameIndex = oldNodes.reduce((count, node, index) => count + (signature(node) === signature(nextNodes[index]) ? 0 : 1), 0);
			if (changedAtSameIndex <= Math.max(2, Math.floor(oldNodes.length * 0.05))) {
				matches = oldNodes.map((node, index) => [index, index]);
			}
		}
		(matches || lcsMatches(oldNodes, nextNodes)).forEach(([oldIndex, nextIndex]) => {
			if (!oldNodes[oldIndex].id) return;
			usedOld.add(oldIndex); usedNext.add(nextIndex); oldForNext.set(nextIndex, oldIndex);
			nextNodes[nextIndex].id = oldNodes[oldIndex].id;
		});

		// Pair renamed lines within their already matched parent, in source order.
		for (let nextIndex = 0; nextIndex < nextNodes.length; nextIndex++) {
			if (usedNext.has(nextIndex)) continue;
			const next = nextNodes[nextIndex];
			const matchedParent = next.parent && next.parent.id;
			const candidates = oldNodes.map((node, index) => ({ node, index }))
				.filter(item => !usedOld.has(item.index) && item.node.id &&
					(parentIdOf(item.node) === matchedParent || (!next.parent && !parentIdOf(item.node))) &&
					(item.node.level || 0) === (next.level || 0));
			if (!candidates.length) continue;
			candidates.sort((a, b) => Math.abs(a.index - nextIndex) - Math.abs(b.index - nextIndex) || a.index - b.index);
			const chosen = candidates[0];
			usedOld.add(chosen.index); usedNext.add(nextIndex); oldForNext.set(nextIndex, chosen.index);
			next.id = chosen.node.id;
		}

		// Match renamed ancestors first so their unchanged descendants can follow.
		for (let nextIndex = 0; nextIndex < nextNodes.length; nextIndex++) {
			const oldIndex = oldForNext.get(nextIndex);
			if (oldIndex !== undefined) nextNodes[nextIndex].id = oldNodes[oldIndex].id;
		}
		for (let nextIndex = 0; nextIndex < nextNodes.length; nextIndex++) {
			if (nextNodes[nextIndex].id) continue;
			const parent = nextNodes[nextIndex].parent;
			const candidates = oldNodes.map((node, index) => ({ node, index }))
				.filter(item => !usedOld.has(item.index) && item.node.id &&
					parentIdOf(item.node) === (parent && parent.id) && (item.node.level || 0) === (nextNodes[nextIndex].level || 0));
			if (candidates.length) {
				candidates.sort((a, b) => Math.abs(a.index - nextIndex) - Math.abs(b.index - nextIndex) || a.index - b.index);
				const chosen = candidates[0];
				usedOld.add(chosen.index); nextNodes[nextIndex].id = chosen.node.id;
			}
		}

		const previousCounter = oldNodes.reduce((highest, node) => {
			const match = /^n(\d+)$/.exec(String(node.id || ''));
			return match ? Math.max(highest, Number(match[1]) + 1) : highest;
		}, 1);
		let counter = Math.max(previousCounter, Number(nextId) || 1);
		nextNodes.forEach(node => {
			if (!node.id) node.id = `n${counter++}`;
		});
		const records = nextNodes.map(node => ({
			id: node.id,
			line: lineOf(node),
			level: node.level || 0,
			parentId: node.parent ? node.parent.id : null
		}));
		return { nodes: nextNodes, records, nextId: counter };
	}

	return { assignStableNodeIds };
}));
