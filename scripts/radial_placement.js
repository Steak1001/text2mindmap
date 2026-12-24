// Deterministic, incremental radial placement. This module has no browser dependencies.
(function(root, factory) {
	const api = factory();
	if (typeof module !== 'undefined' && module.exports) module.exports = api;
	if (root) root.radialPlacement = api;
}(typeof window !== 'undefined' ? window : null, function() {
	const BASE_GAP = 52;
	const RING_STEP = 26;
	const ANGLE_STEP = Math.PI / 12;

	function hash(value) {
		let result = 2166136261;
		for (const char of String(value)) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
		return result >>> 0;
	}
	function mapOf(value) { return value instanceof Map ? value : new Map(Object.entries(value || {})); }
	function halfExtent(node, angle, axis) {
		const cosine = Math.abs(Math.cos(angle)), sine = Math.abs(Math.sin(angle));
		return axis === 'x' ? (node.width * cosine + node.height * sine) / 2 : (node.width * sine + node.height * cosine) / 2;
	}
	function boxesOverlap(a, b, padding = 4) {
		return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + padding &&
			Math.abs(a.y - b.y) < (a.height + b.height) / 2 + padding;
	}
	function orientation(a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }
	function segmentsCross(a, b, c, d) {
		const one = orientation(a, b, c), two = orientation(a, b, d);
		const three = orientation(c, d, a), four = orientation(c, d, b);
		return one * two < -1e-6 && three * four < -1e-6;
	}
	function segmentHitsBox(a, b, box) {
		const left = box.x - box.width / 2, right = box.x + box.width / 2;
		const top = box.y - box.height / 2, bottom = box.y + box.height / 2;
		let low = 0, high = 1;
		const dx = b.x - a.x, dy = b.y - a.y;
		for (const [p, q] of [[-dx, a.x - left], [dx, right - a.x], [-dy, a.y - top], [dy, bottom - a.y]]) {
			if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
			const ratio = q / p;
			if (p < 0) low = Math.max(low, ratio); else high = Math.min(high, ratio);
			if (low > high) return false;
		}
		return high > 1e-4 && low < 1 - 1e-4;
	}
	function siblingAngle(node, parent, nodes, positions, rootIndex) {
		const parentPoint = positions.get(parent.id);
		const siblings = nodes.filter(item => item.parentId === node.parentId);
		const index = siblings.findIndex(item => item.id === node.id);
		if (rootIndex) {
			const rootAngles = [0, Math.PI, -Math.PI / 2, Math.PI / 2, -Math.PI / 4, Math.PI * 3 / 4, Math.PI / 4, -Math.PI * 3 / 4];
			return rootAngles[index % rootAngles.length] + (hash(`${node.id}:angle`) % 9 - 4) * 0.012;
		}
		const previous = siblings.slice(0, index).reverse().find(item => positions.has(item.id));
		if (previous) {
			const last = positions.get(previous.id);
			const priorAngle = Math.atan2(last.y - parentPoint.y, last.x - parentPoint.x);
			const sign = hash(`${node.id}:side`) % 2 ? 1 : -1;
			return priorAngle + sign * (0.24 + (hash(`${node.id}:angle`) % 7) / 100);
		}
		if (!node.parentId) return 0;
		const grandparentNode = nodes.find(item => item.id === parent.parentId);
		const grandparent = grandparentNode && positions.get(grandparentNode.id);
		const away = grandparent && parentPoint ? Math.atan2(parentPoint.y - grandparent.y, parentPoint.x - grandparent.x) : 0;
		return away + (hash(`${node.id}:angle`) % 9 - 4) * 0.012;
	}

	function placeRadial(nodes, previousPositions = {}, options = {}) {
		const positions = options.tidy ? new Map() : mapOf(previousPositions);
		const ordered = nodes.map((node, index) => ({
			id: String(node.id), parentId: node.parentId == null ? null : String(node.parentId),
			width: Math.max(1, Number(node.width) || 80), height: Math.max(1, Number(node.height) || 30), index
		}));
		const byId = new Map(ordered.map(node => [node.id, node]));
		for (const node of ordered) {
			const old = positions.get(node.id);
			if (old && Number.isFinite(old.x) && Number.isFinite(old.y)) {
				positions.set(node.id, { ...old, x: old.x, y: old.y });
				continue;
			}
			if (!node.parentId) {
				positions.set(node.id, { x: 0, y: 0, kind: 'auto', locked: false });
				continue;
			}
			const parentNode = byId.get(node.parentId);
			const parent = parentNode && positions.get(node.parentId);
			if (!parent) continue;
			const baseAngle = siblingAngle(node, parentNode, ordered, positions, parentNode.parentId == null);
			const jitter = ((hash(`${node.id}:distance`) % 15) - 7) * 0.8;
			const gap = BASE_GAP + jitter;
			const parentExtent = angle => halfExtent(parentNode, angle, 'x');
			const childExtent = angle => halfExtent(node, angle, 'x');
			const candidates = [];
			for (let ring = 0; ring < 100; ring++) {
				for (let step = 0; step < 24; step++) {
					const offset = step === 0 ? 0 : (step % 2 ? 1 : -1) * Math.ceil(step / 2) * ANGLE_STEP;
					const angle = baseAngle + offset;
					const distance = parentExtent(angle) + childExtent(angle) + gap + ring * RING_STEP;
					const point = { x: parent.x + Math.cos(angle) * distance, y: parent.y + Math.sin(angle) * distance };
					const candidate = { ...point, width: node.width, height: node.height };
					if (ordered.some(other => other.id !== node.id && positions.has(other.id) && boxesOverlap(candidate, { ...positions.get(other.id), width: other.width, height: other.height }))) continue;
					if (ordered.some(other => other.id !== node.parentId && positions.has(other.id) && segmentHitsBox(parent, point, { ...positions.get(other.id), width: other.width, height: other.height }))) continue;
					let crossing = false;
					for (const other of ordered) {
						if (!other.parentId || other.id === node.parentId || other.parentId === node.parentId || !positions.has(other.id) || !positions.has(other.parentId)) continue;
						if (segmentsCross(parent, point, positions.get(other.parentId), positions.get(other.id))) { crossing = true; break; }
					}
					if (!crossing) { candidates.push({ ...point, ring, step }); break; }
				}
				if (candidates.length) break;
			}
			if (!candidates.length) {
				// The canvas is unbounded, so a farther ring always has room. This last pass
				// relaxes line-crossing preference while still preserving every old position.
				for (let ring = 100; ring < 500; ring++) {
					for (let step = 0; step < 24; step++) {
						const offset = step === 0 ? 0 : (step % 2 ? 1 : -1) * Math.ceil(step / 2) * ANGLE_STEP;
						const angle = baseAngle + offset;
						const distance = parentExtent(angle) + childExtent(angle) + gap + ring * RING_STEP;
						const point = { x: parent.x + Math.cos(angle) * distance, y: parent.y + Math.sin(angle) * distance };
						const blockedByBox = ordered.some(other => other.id !== node.id && positions.has(other.id) && boxesOverlap({ ...point, width: node.width, height: node.height }, { ...positions.get(other.id), width: other.width, height: other.height }));
						const blockedLine = ordered.some(other => other.id !== node.parentId && positions.has(other.id) && segmentHitsBox(parent, point, { ...positions.get(other.id), width: other.width, height: other.height }));
						if (!blockedByBox && !blockedLine) {
							candidates.push({ ...point, ring, step }); break;
						}
					}
					if (candidates.length) break;
				}
			}
			if (!candidates.length) {
				// If nearby free space is enclosed by a few boxes, choose the clearest ray
				// and nudge only the automatic branch boxes blocking that new connection.
				let fallback = null;
				for (let ring = 500; ring < 1500 && !fallback; ring++) {
					for (let step = 0; step < 24; step++) {
						const offset = step === 0 ? 0 : (step % 2 ? 1 : -1) * Math.ceil(step / 2) * ANGLE_STEP;
						const angle = baseAngle + offset;
						const distance = parentExtent(angle) + childExtent(angle) + gap + ring * RING_STEP;
						const point = { x: parent.x + Math.cos(angle) * distance, y: parent.y + Math.sin(angle) * distance };
						const box = { ...point, width: node.width, height: node.height };
						if (ordered.some(other => other.id !== node.id && positions.has(other.id) && boxesOverlap(box, { ...positions.get(other.id), width: other.width, height: other.height }))) continue;
						const blocked = ordered.filter(other => other.id !== node.parentId && positions.has(other.id) && segmentHitsBox(parent, point, { ...positions.get(other.id), width: other.width, height: other.height }));
						const pinnedBlockers = blocked.filter(other => positions.get(other.id).kind === 'user' && positions.get(other.id).locked !== false).length;
						const crossings = ordered.filter(other => other.parentId && other.id !== node.parentId && other.parentId !== node.parentId && positions.has(other.id) && positions.has(other.parentId) && segmentsCross(parent, point, positions.get(other.parentId), positions.get(other.id))).length;
						const score = pinnedBlockers * 1000 + blocked.length * 20 + crossings;
						if (!fallback || score < fallback.score) fallback = { ...point, score, blocked };
					}
				}
				if (fallback) {
					const distance = Math.hypot(fallback.x - parent.x, fallback.y - parent.y) || 1;
					const normalX = -(fallback.y - parent.y) / distance, normalY = (fallback.x - parent.x) / distance;
					for (const blocker of fallback.blocked) {
						const original = positions.get(blocker.id);
						if (!segmentHitsBox(parent, fallback, { ...original, width: blocker.width, height: blocker.height })) continue;
						if (original.kind === 'user' && original.locked !== false) continue;
						const subtree = ordered.filter(other => {
							for (let current = other; current; current = current.parentId ? byId.get(current.parentId) : null) if (current.id === blocker.id) return true;
							return false;
						});
						const subtreeIds = new Set(subtree.map(item => item.id));
						const shift = Math.max(blocker.width, blocker.height, 40) + 18;
						for (let attempt = 1; attempt <= 8; attempt++) {
							const side = attempt % 2 ? 1 : -1;
							const dx = normalX * shift * Math.ceil(attempt / 2) * side;
							const dy = normalY * shift * Math.ceil(attempt / 2) * side;
							const moved = subtree.map(item => ({ item, point: { ...positions.get(item.id), x: positions.get(item.id).x + dx, y: positions.get(item.id).y + dy } }));
							const collides = moved.some(({ item, point }) => ordered.some(other => !subtreeIds.has(other.id) && positions.has(other.id) && boxesOverlap({ ...point, width: item.width, height: item.height }, { ...positions.get(other.id), width: other.width, height: other.height })));
							if (collides) continue;
							moved.forEach(({ item, point }) => positions.set(item.id, point));
							break;
						}
					}
					candidates.push({ ...fallback, ring: 500, step: 0 });
				}
			}
			const chosen = candidates[0];
			if (chosen) positions.set(node.id, { x: chosen.x, y: chosen.y, kind: 'auto', locked: false });
		}
		return Object.fromEntries(positions);
	}

	return { placeRadial, boxesOverlap, segmentsCross, segmentHitsBox };
}));
