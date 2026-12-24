// Lightweight Canvas 2D mind map renderer. No force simulation or canvas framework.
(function() {
	const palette = ['#3f3a3a', '#2365ba', '#16a85a', '#db482b', '#d58a12', '#365c8e', '#31975a', '#c2583f', '#9d793f', '#777777'];
	const state = { canvas: null, ctx: null, nodes: [], links: [], tree: null, nodeRecords: [], nextNodeId: 1, collapsed: new Set(), width: 0, height: 0, zoom: 1, panX: 0, panY: 0, pointer: null, preferences: null, frame: 0, lastTick: 0, hasFitted: false, userAdjustedView: false, selectedNode: null, panTween: null, tidyNext: false };
	const savedPositions = new Map();
	let frameKind = '';
	function stopFrame() {
		if (!state.frame) return;
		if (frameKind === 'timeout') clearTimeout(state.frame);
		else cancelAnimationFrame(state.frame);
		state.frame = 0;
		frameKind = '';
	}
	function scheduleFrame(delay) {
		if (state.frame) return;
		if (delay) {
			frameKind = 'timeout';
			state.frame = setTimeout(() => animate(performance.now()), delay);
		} else {
			frameKind = 'raf';
			state.frame = requestAnimationFrame(animate);
		}
	}
	function keyFor(node) {
		return node.id;
	}

	function persistPositions() {
		if (!window.documentManager) return;
		window.documentManager.updatePositions(Object.fromEntries(savedPositions));
	}

	function readPreferences() {
		const defaults = { coloringMode: 2, lockAfterMoving: true, motionEnabled: true, layoutMode: 'radial', colors: palette.slice() };
		try {
			const stored = JSON.parse(localStorage.getItem('text2mindmap_renderer_preferences'));
			if (stored && typeof stored === 'object') {
				return { ...defaults, ...stored, colors: Array.isArray(stored.colors) ? stored.colors : defaults.colors };
			}
		} catch (error) {}
		return defaults;
	}

	function colorFor(node) {
		const index = state.preferences.coloringMode === 1 ? node.level : node.branch;
		return state.preferences.colors[Math.min(index, state.preferences.colors.length - 1)] || palette[0];
	}

	function measureNode(node) {
		const fontSize = Math.max(11, Math.round(20 * (1 - 0.17 * node.level)));
		state.ctx.font = `${fontSize}px Helvetica, Verdana, sans-serif`;
		const maxWidth = 240;
		const words = node.label.split(/\s+/);
		const lines = [];
		let line = '';
		words.forEach(word => {
			const candidate = line ? `${line} ${word}` : word;
			if (line && state.ctx.measureText(candidate).width > maxWidth) {
				lines.push(line);
				line = word;
			} else line = candidate;
		});
		lines.push(line || ' ');
		const width = Math.min(maxWidth, Math.max(20, ...lines.map(text => state.ctx.measureText(text).width))) + 20 + (node.children.length ? 18 : 0);
		return { width, height: lines.length * (fontSize + 2) + 10, fontSize, lines };
	}

	function assignPosition(node, position) {
		const kind = position.kind || (typeof position.locked === 'boolean' ? 'user' : 'auto');
		node.targetX = position.x;
		node.targetY = position.y;
		node.positionKind = kind;
		node.isFree = kind === 'user' && position.locked === false;
		node.isPinned = kind === 'user' && position.locked !== false;
	}

	function visibleTree(tree) {
		state.nodes = [];
		state.links = [];
		const visit = node => {
			state.nodes.push(node);
			if (state.collapsed.has(keyFor(node))) return;
			node.children.forEach(child => {
				state.links.push({ source: node, target: child, label: child.linkLabel });
				visit(child);
			});
		};
		if (tree.root) visit(tree.root);
	}

	function layoutStructured(tree) {
		if (!tree.root) return [];
		const countLeaves = node => {
			node.leaves = state.collapsed.has(keyFor(node)) || !node.children.length
				? 1 : node.children.reduce((sum, child) => sum + countLeaves(child), 0);
			return node.leaves;
		};
		countLeaves(tree.root);
		const place = (node, start, end) => {
			const saved = savedPositions.get(keyFor(node));
			if (saved) assignPosition(node, saved);
			else {
				const position = node === tree.root ? { x: 0, y: 0, kind: 'auto', locked: false } : {
					x: node.level * 250, y: (start + end) / 2 * 120, kind: 'auto', locked: false
				};
				savedPositions.set(keyFor(node), position);
				assignPosition(node, position);
			}
			let cursor = start;
			node.children.forEach(child => {
				const span = (end - start) * child.leaves / node.leaves;
				place(child, cursor, cursor + span);
				cursor += span;
			});
		};
		place(tree.root, -tree.root.leaves / 2, tree.root.leaves / 2);
		return [];
	}

	function layout(tree, forceTidy = false) {
		const previousMotion = new Map(state.nodes.map(node => [keyFor(node), node]));
		if (!tree.root) {
			const hadPositions = savedPositions.size > 0;
			savedPositions.clear();
			state.nodes = [];
			state.links = [];
			state.tidyNext = false;
			if (hadPositions) persistPositions();
			return [];
		}
		tree.nodes.forEach(node => {
			const box = measureNode(node);
			node.width = box.width; node.height = box.height;
			node.fontSize = box.fontSize; node.lines = box.lines;
		});
		const previouslyPlaced = new Set(savedPositions.keys());
		const currentIds = new Set(tree.nodes.map(keyFor));
		for (const id of savedPositions.keys()) if (!currentIds.has(id)) savedPositions.delete(id);
		let newlyPlaced = [];
		if (state.preferences.layoutMode === 'left-to-right') {
			layoutStructured(tree);
			newlyPlaced = tree.nodes.filter(node => !previouslyPlaced.has(keyFor(node)));
		} else {
			const shouldTidy = forceTidy || state.tidyNext || !tree.nodes.some(node => savedPositions.has(keyFor(node)));
			const placed = window.radialPlacement.placeRadial(tree.nodes.map(node => ({
				id: keyFor(node), parentId: node.parent ? keyFor(node.parent) : null, width: node.width, height: node.height
			})), Object.fromEntries(savedPositions), { tidy: shouldTidy });
			savedPositions.clear();
			Object.entries(placed).forEach(([id, position]) => savedPositions.set(id, position));
			tree.nodes.forEach(node => assignPosition(node, savedPositions.get(keyFor(node))));
			newlyPlaced = tree.nodes.filter(node => !previouslyPlaced.has(keyFor(node)) || shouldTidy);
			state.tidyNext = false;
		}
		visibleTree(tree);
		state.nodes.forEach(node => {
			const previous = previousMotion.get(keyFor(node));
			if (!previous) return;
			for (const property of ['x', 'y', 'vx', 'vy', 'floatX', 'floatY', 'floatPhase', 'isFollowing', 'popStart']) {
				if (previous[property] !== undefined) node[property] = previous[property];
			}
		});
		if (newlyPlaced.length) persistPositions();
		state.tidyNext = false;
		return newlyPlaced.filter(node => state.nodes.includes(node));
	}

	function isMotionActive() {
		return state.preferences.motionEnabled && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
	}

	function phaseFor(id) {
		let hash = 2166136261;
		for (const char of String(id)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
		return ((hash >>> 0) / 4294967296) * Math.PI * 2;
	}

	function startMotion() {
		const motionActive = isMotionActive();
		if (!isMotionActive() && state.panTween) {
			state.panX = state.panTween.toX; state.panY = state.panTween.toY;
			state.panTween = null;
		}
		state.nodes.forEach(node => {
			if (!motionActive) {
				node.x = node.targetX; node.y = node.targetY;
				node.vx = node.vy = 0;
				node.floatX = node.floatY = 0;
				node.isFollowing = false;
				delete node.popStart;
				return;
			}
			if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
				node.x = node.targetX; node.y = node.targetY;
				node.vx = node.vy = 0;
				node.floatPhase = phaseFor(node.id);
				node.floatX = node.floatY = 0;
				node.isFollowing = false;
			}
		});
		if (!state.nodes.length) { stopFrame(); draw(); return; }
		if (motionActive && (state.panTween || state.nodes.some(node => node.isFree || node.isFollowing || node.popStart != null))) scheduleFrame();
		else if (!state.panTween && !state.nodes.some(node => node.popStart != null)) stopFrame();
		draw();
	}

	function animate(now) {
		state.frame = 0;
		frameKind = '';
		const reducedMotion = !isMotionActive();
		const delta = Math.min(2, Math.max(0.25, (now - (state.lastTick || now)) / 16.67));
		state.lastTick = now;
		let following = false;
		state.nodes.forEach(node => {
			if (node.isFollowing && !reducedMotion) {
				node.vx = (node.vx + (node.targetX - node.x) * 0.05 * delta) * Math.pow(0.73, delta);
				node.vy = (node.vy + (node.targetY - node.y) * 0.05 * delta) * Math.pow(0.73, delta);
				node.x += node.vx * delta; node.y += node.vy * delta;
				if (Math.hypot(node.targetX - node.x, node.targetY - node.y) < 0.8 && Math.hypot(node.vx, node.vy) < 0.8) {
					node.x = node.targetX; node.y = node.targetY; node.vx = node.vy = 0; node.isFollowing = false;
				}
			}
			following ||= !!node.isFollowing;
			if (state.pointer?.draggingNodes?.has(node)) {
				node.floatX = node.floatY = 0;
				return;
			}
			const phase = now * 0.00075 + node.floatPhase;
			const amplitude = reducedMotion || !node.isFree ? 0 : 7;
			node.floatX = Math.sin(phase) * amplitude;
			node.floatY = Math.cos(phase * 0.83) * amplitude;
		});
		if (state.panTween) {
			const tween = state.panTween;
			const progress = Math.min(1, (now - tween.start) / tween.duration);
			const eased = 1 - Math.pow(1 - progress, 3);
			state.panX = tween.fromX + (tween.toX - tween.fromX) * eased;
			state.panY = tween.fromY + (tween.toY - tween.fromY) * eased;
			if (progress >= 1) state.panTween = null;
		}
		draw();
		const hasFreeNodes = state.nodes.some(node => node.isFree);
		const hasPoppingNodes = state.nodes.some(node => node.popStart != null);
		if (!reducedMotion && (following || state.panTween || hasPoppingNodes)) scheduleFrame();
		else if (!reducedMotion && hasFreeNodes) scheduleFrame(80);
	}

	function draw() {
		if (!state.ctx) return;
		const { ctx, width, height, canvas } = state;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			canvas.style.width = `${width}px`;
			canvas.style.height = `${height}px`;
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, width, height);
		ctx.save();
		ctx.translate(width / 2 + state.panX, height / 2 + state.panY);
		ctx.scale(state.zoom, state.zoom);
		ctx.lineWidth = 1.5;
		ctx.strokeStyle = '#cccccc';
		ctx.fillStyle = '#666666';
		ctx.font = '11px Arial, sans-serif';
		state.links.forEach(link => {
			ctx.beginPath();
			ctx.moveTo(link.source.x + link.source.floatX, link.source.y + link.source.floatY);
			ctx.lineTo(link.target.x + link.target.floatX, link.target.y + link.target.floatY);
			ctx.stroke();
			if (link.label) {
				const x = (link.source.x + link.source.floatX + link.target.x + link.target.floatX) / 2;
				const y = (link.source.y + link.source.floatY + link.target.y + link.target.floatY) / 2;
				ctx.fillText(link.label, x - ctx.measureText(link.label).width / 2, y - 5);
			}
		});
		state.nodes.forEach(node => {
			const nodeX = node.x + node.floatX;
			const nodeY = node.y + node.floatY;
			let popScale = 1;
			if (node.popStart != null) {
				const progress = Math.max(0, (performance.now() - node.popStart) / 380);
				if (progress >= 1) delete node.popStart;
				else popScale = 1 - Math.exp(-7 * progress) * Math.cos(11 * progress);
			}
			const x = -node.width / 2;
			const y = -node.height / 2;
			ctx.save();
			ctx.translate(nodeX, nodeY);
			ctx.scale(popScale, popScale);
			ctx.save();
			ctx.shadowColor = 'rgba(0, 0, 0, .28)';
			ctx.shadowBlur = 3;
			ctx.shadowOffsetY = 2;
			ctx.fillStyle = colorFor(node);
			ctx.beginPath();
			ctx.roundRect(x, y, node.width, node.height, 2);
			ctx.fill();
			ctx.restore();
			ctx.fillStyle = '#ffffff';
			ctx.font = `${node.fontSize}px Helvetica, Verdana, sans-serif`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			const lineHeight = node.fontSize + 2;
			const firstY = -(node.lines.length - 1) * lineHeight / 2;
			node.lines.forEach((line, index) => ctx.fillText(line, 0, firstY + index * lineHeight));
			if (node.children.length) {
				const badgeX = x + node.width - 10;
				ctx.beginPath(); ctx.arc(badgeX, 0, 7, 0, Math.PI * 2);
				ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fill();
				ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1; ctx.stroke();
				ctx.font = 'bold 11px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
				ctx.fillText(state.collapsed.has(keyFor(node)) ? '+' : '-', badgeX, 0.5);
			}
			ctx.restore();
		});
		ctx.restore();
	}

	function resize() {
		if (!state.canvas) return;
		const rect = state.canvas.parentElement.getBoundingClientRect();
		const dimensionsChanged = rect.width !== state.width || rect.height !== state.height;
		state.width = Math.max(1, rect.width);
		state.height = Math.max(1, rect.height);
		if (state.nodes.length && (!state.hasFitted || (dimensionsChanged && !state.userAdjustedView))) fitToView();
		draw();
	}

	function fitToView() {
		const left = Math.min(...state.nodes.map(node => node.targetX - node.width / 2));
		const right = Math.max(...state.nodes.map(node => node.targetX + node.width / 2));
		const top = Math.min(...state.nodes.map(node => node.targetY - node.height / 2));
		const bottom = Math.max(...state.nodes.map(node => node.targetY + node.height / 2));
		const contentWidth = Math.max(1, right - left);
		const contentHeight = Math.max(1, bottom - top);
		state.zoom = Math.max(0.3, Math.min(1.6, (state.width - 80) / contentWidth, (state.height - 80) / contentHeight));
		state.panX = -(left + right) / 2 * state.zoom;
		state.panY = -(top + bottom) / 2 * state.zoom;
		state.hasFitted = true;
	}

	function revealNewNodes(nodes) {
		if (!state.canvas || !state.hasFitted || !nodes.length) return;
		let visible = nodes;
		const margin = 30;
		const bounds = list => {
			const rectangles = list.map(node => {
				const x = state.width / 2 + state.panX + (node.x + node.floatX) * state.zoom;
				const y = state.height / 2 + state.panY + (node.y + node.floatY) * state.zoom;
				return { left: x - node.width * state.zoom / 2, right: x + node.width * state.zoom / 2,
					top: y - node.height * state.zoom / 2, bottom: y + node.height * state.zoom / 2 };
			});
			return { left: Math.min(...rectangles.map(rect => rect.left)), right: Math.max(...rectangles.map(rect => rect.right)),
				top: Math.min(...rectangles.map(rect => rect.top)), bottom: Math.max(...rectangles.map(rect => rect.bottom)) };
		};
		let box = bounds(visible);
		if (box.right - box.left > state.width - margin * 2 || box.bottom - box.top > state.height - margin * 2) {
			visible = [nodes[nodes.length - 1]];
			box = bounds(visible);
		}
		let dx = 0, dy = 0;
		if (box.left < margin) dx = margin - box.left;
		else if (box.right > state.width - margin) dx = state.width - margin - box.right;
		if (box.top < margin) dy = margin - box.top;
		else if (box.bottom > state.height - margin) dy = state.height - margin - box.bottom;
		if (!dx && !dy) return;
		state.userAdjustedView = true;
		if (!isMotionActive()) { state.panX += dx; state.panY += dy; draw(); return; }
		state.panTween = { fromX: state.panX, fromY: state.panY, toX: state.panX + dx, toY: state.panY + dy, start: performance.now(), duration: 260 };
		scheduleFrame();
	}

	function worldPoint(event) {
		const rect = state.canvas.getBoundingClientRect();
		return { x: (event.clientX - rect.left - state.width / 2 - state.panX) / state.zoom, y: (event.clientY - rect.top - state.height / 2 - state.panY) / state.zoom };
	}

	function hitTest(point) {
		let hit = null;
		let distance = Infinity;
		for (let index = state.nodes.length - 1; index >= 0; index--) {
			const node = state.nodes[index];
			const dx = point.x - node.x - node.floatX;
			const dy = point.y - node.y - node.floatY;
			const nextDistance = dx * dx + dy * dy;
			if (Math.abs(dx) <= node.width / 2 && Math.abs(dy) <= node.height / 2 &&
				(nextDistance < distance || (nextDistance === distance && node.level < hit.level))) {
				hit = node;
				distance = nextDistance;
			}
		}
		return hit;
	}

	function collectSubtree(root) {
		const result = [];
		const visit = node => {
			result.push(node);
			node.children.forEach(visit);
		};
		if (root) visit(root);
		return result;
	}

	function selectNode(node) {
		const textarea = document.getElementById('textArea');
		if (!textarea || !node) return;
		const line = state.tree.lines[node.lineIndex] || '';
		textarea.focus();
		textarea.setSelectionRange(node.sourceStart, node.sourceStart + line.length);
		textarea.scrollTop = node.lineIndex * parseFloat(getComputedStyle(textarea).lineHeight || 18);
	}

	function installPointerHandlers() {
		state.canvas.addEventListener('pointerdown', event => {
			state.panTween = null;
			const point = worldPoint(event);
			const node = hitTest(point);
			state.selectedNode = node;
			state.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, panX: state.panX, panY: state.panY, node, moved: false };
			if (node) {
				state.pointer.startWorld = point;
				state.pointer.dragNodes = collectSubtree(node);
				state.pointer.staticMode = !isMotionActive();
				state.pointer.draggingNodes = new Set(state.pointer.staticMode ? state.pointer.dragNodes : [node]);
				state.pointer.positions = state.pointer.dragNodes.map(item => ({
					node: item,
					x: item.x,
					y: item.y,
					targetX: item.targetX,
					targetY: item.targetY
				}));
			}
			state.canvas.setPointerCapture(event.pointerId);
			state.canvas.style.cursor = node ? 'grabbing' : 'grabbing';
		});
		state.canvas.addEventListener('pointermove', event => {
			const gesture = state.pointer;
			if (!gesture || gesture.id !== event.pointerId) return;
			if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 3) gesture.moved = true;
			if (gesture.node) {
				const point = worldPoint(event);
				const deltaX = point.x - gesture.startWorld.x;
				const deltaY = point.y - gesture.startWorld.y;
				if (gesture.moved && !gesture.staticMode && !gesture.startedSpringDrag) {
					gesture.startedSpringDrag = true;
					gesture.dragNodes.slice(1).forEach(node => {
						node.isPinned = false;
						node.isFree = false;
						node.isFollowing = true;
					});
				}
				gesture.positions.forEach(position => {
					position.node.targetX = position.targetX + deltaX;
					position.node.targetY = position.targetY + deltaY;
					if (gesture.staticMode || position.node === gesture.node) {
						position.node.x = position.x + deltaX;
						position.node.y = position.y + deltaY;
						position.node.floatX = position.node.floatY = 0;
						position.node.vx = position.node.vy = 0;
					}
				});
				if (!gesture.staticMode && isMotionActive()) scheduleFrame();
			} else {
				state.panTween = null;
				state.panX = gesture.panX + event.clientX - gesture.x;
				state.panY = gesture.panY + event.clientY - gesture.y;
				if (gesture.moved) state.userAdjustedView = true;
			}
			draw();
		});
		const finish = event => {
			const gesture = state.pointer;
			if (!gesture || gesture.id !== event.pointerId) return;
			if (!gesture.moved && gesture.node) selectNode(gesture.node);
			if (gesture.node && gesture.moved) {
				gesture.dragNodes.forEach((node, index) => {
					const shouldPin = gesture.staticMode ? state.preferences.lockAfterMoving : (index === 0 && state.preferences.lockAfterMoving);
					node.isFree = !shouldPin;
					node.isPinned = shouldPin;
					savedPositions.set(keyFor(node), {
						x: node.targetX,
						y: node.targetY,
						kind: 'user',
						locked: shouldPin
					});
				});
				persistPositions();
			}
			state.pointer = null;
			state.canvas.style.cursor = 'move';
			if (isMotionActive() && state.nodes.some(node => node.isFollowing || node.isFree)) scheduleFrame();
		};
		state.canvas.addEventListener('pointerup', finish);
		state.canvas.addEventListener('pointercancel', finish);
		state.canvas.addEventListener('dblclick', event => {
			const node = hitTest(worldPoint(event));
			if (node) mindmap.toggleCollapse(node);
		});
		state.canvas.addEventListener('wheel', event => {
			event.preventDefault();
			state.panTween = null;
			const oldZoom = state.zoom;
			state.zoom = Math.max(0.35, Math.min(3, oldZoom * (event.deltaY < 0 ? 1.1 : 0.9)));
			state.userAdjustedView = true;
			const rect = state.canvas.getBoundingClientRect();
			const px = event.clientX - rect.left - state.width / 2;
			const py = event.clientY - rect.top - state.height / 2;
			state.panX = px - (px - state.panX) * state.zoom / oldZoom;
			state.panY = py - (py - state.panY) * state.zoom / oldZoom;
			draw();
		}, { passive: false });
	}

	function renderColors() {
		const container = document.getElementById('colorsdiv');
		if (!container) return;
		const count = Math.max(2, Math.min(10, state.preferences.colors.length));
		container.replaceChildren();
		for (let index = 0; index < count; index++) {
			const row = document.createElement('label');
			row.className = 'renderer-color-row';
			const input = document.createElement('input');
			input.type = 'color';
			input.value = state.preferences.colors[index] || palette[index];
			input.addEventListener('input', () => {
				state.preferences.colors[index] = input.value;
				persistPreferences();
				draw();
			});
			row.append(input, document.createTextNode(`${state.preferences.coloringMode === 1 ? 'Level' : 'Branch'} ${index || 'Root'}`));
			container.append(row);
		}
	}

	function persistPreferences() {
		try { localStorage.setItem('text2mindmap_renderer_preferences', JSON.stringify(state.preferences)); } catch (error) {}
	}

	function setZoom(value) {
		state.userAdjustedView = true;
		state.zoom = Math.max(0.35, Math.min(3, value));
		draw();
	}

	function exportSnapshot() {
		const nodes = state.nodes.map(node => ({ ...node, x: node.x + node.floatX, y: node.y + node.floatY }));
		const byKey = new Map(nodes.map(node => [keyFor(node), node]));
		const links = state.links.map(link => ({ source: byKey.get(keyFor(link.source)), target: byKey.get(keyFor(link.target)), label: link.label })).filter(link => link.source && link.target);
		if (!nodes.length) return null;
		const padding = 32;
		const left = Math.min(...nodes.map(node => node.x - node.width / 2)) - padding;
		const right = Math.max(...nodes.map(node => node.x + node.width / 2)) + padding;
		const top = Math.min(...nodes.map(node => node.y - node.height / 2)) - padding;
		const bottom = Math.max(...nodes.map(node => node.y + node.height / 2)) + padding;
		const background = getComputedStyle(document.getElementById('stageHolder')).backgroundColor;
		return { nodes, links, left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top), background: background === 'rgba(0, 0, 0, 0)' ? '#ffffff' : background };
	}

	function createExportCanvas() {
		const snapshot = exportSnapshot();
		if (!snapshot) return null;
		const scale = Math.min(2, 12000 / snapshot.width, 12000 / snapshot.height);
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.ceil(snapshot.width * scale));
		canvas.height = Math.max(1, Math.ceil(snapshot.height * scale));
		const ctx = canvas.getContext('2d');
		ctx.scale(scale, scale);
		ctx.translate(-snapshot.left, -snapshot.top);
		ctx.fillStyle = snapshot.background;
		ctx.fillRect(snapshot.left, snapshot.top, snapshot.width, snapshot.height);
		ctx.strokeStyle = '#cccccc';
		ctx.lineWidth = 1.5;
		ctx.font = '11px Arial, sans-serif';
		snapshot.links.forEach(link => {
			ctx.beginPath(); ctx.moveTo(link.source.x, link.source.y); ctx.lineTo(link.target.x, link.target.y); ctx.stroke();
			if (link.label) {
				const x = (link.source.x + link.target.x) / 2, y = (link.source.y + link.target.y) / 2;
				ctx.fillStyle = '#666666'; ctx.fillText(link.label, x - ctx.measureText(link.label).width / 2, y - 5);
			}
		});
		snapshot.nodes.forEach(node => {
			const x = node.x - node.width / 2, y = node.y - node.height / 2;
			ctx.fillStyle = colorFor(node); ctx.beginPath(); ctx.roundRect(x, y, node.width, node.height, 2); ctx.fill();
			ctx.fillStyle = '#ffffff'; ctx.font = `${node.fontSize}px Helvetica, Verdana, sans-serif`;
			ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
			const lineHeight = node.fontSize + 2, firstY = node.y - (node.lines.length - 1) * lineHeight / 2;
			node.lines.forEach((line, index) => ctx.fillText(line, node.x, firstY + index * lineHeight));
		});
		return canvas;
	}

	function escapeXML(value) {
		return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
	}

	function exportSVG() {
		const snapshot = exportSnapshot();
		if (!snapshot) return '';
		const shapes = snapshot.links.map(link => {
			const label = link.label ? `<text x="${(link.source.x + link.target.x) / 2}" y="${(link.source.y + link.target.y) / 2 - 5}" text-anchor="middle" fill="#666" font="11px Arial">${escapeXML(link.label)}</text>` : '';
			return `<line x1="${link.source.x}" y1="${link.source.y}" x2="${link.target.x}" y2="${link.target.y}" stroke="#ccc" stroke-width="1.5"/>${label}`;
		}).join('');
		const boxes = snapshot.nodes.map(node => {
			const x = node.x - node.width / 2, y = node.y - node.height / 2;
			const lineHeight = node.fontSize + 2, firstY = node.y - (node.lines.length - 1) * lineHeight / 2;
			const text = node.lines.map((line, index) => `<text x="${node.x}" y="${firstY + index * lineHeight}" text-anchor="middle" dominant-baseline="middle" fill="#fff" font-family="Helvetica,Verdana,sans-serif" font-size="${node.fontSize}">${escapeXML(line)}</text>`).join('');
			return `<rect x="${x}" y="${y}" width="${node.width}" height="${node.height}" rx="2" fill="${escapeXML(colorFor(node))}"/>${text}`;
		}).join('');
		return `<svg xmlns="http://www.w3.org/2000/svg" width="${snapshot.width}" height="${snapshot.height}" viewBox="0 0 ${snapshot.width} ${snapshot.height}"><rect width="100%" height="100%" fill="${escapeXML(snapshot.background)}"/><g transform="translate(${-snapshot.left} ${-snapshot.top})">${shapes}${boxes}</g></svg>`;
	}

	const mindmap = {
		setDocument(document) {
			stopFrame();
			state.panTween = null;
			savedPositions.clear();
			state.nodes = [];
			state.links = [];
			state.tree = null;
			state.nodeRecords = Array.isArray(document && document.nodeIds) ? document.nodeIds : [];
			state.nextNodeId = Math.max(1, Number(document && document.nextNodeId) || 1);
			state.pointer = null;
			state.collapsed = new Set(Object.entries(document && document.collapsed || {}).filter(([, value]) => value).map(([key]) => key));
			if (document && document.positions) {
				Object.entries(document.positions).forEach(([key, position]) => {
					if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
						savedPositions.set(key, { ...position, x: position.x, y: position.y,
							kind: position.kind || (typeof position.locked === 'boolean' ? 'user' : 'auto'),
							locked: position.locked === true });
					}
				});
			}
			state.userAdjustedView = false;
			state.hasFitted = false;
		},
		render() {
			if (!state.canvas) {
				const holder = document.getElementById('stageHolder');
				if (!holder) return;
				state.canvas = document.createElement('canvas');
				state.canvas.className = 'mindmap-canvas';
				state.canvas.setAttribute('role', 'img');
				state.canvas.setAttribute('aria-label', 'Rendered mind map. Drag nodes to move them, or drag empty space to pan.');
				holder.replaceChildren(state.canvas);
				state.ctx = state.canvas.getContext('2d');
				installPointerHandlers();
				if (window.ResizeObserver) new ResizeObserver(resize).observe(holder);
				else window.addEventListener('resize', resize);
				state.preferences = readPreferences();
				const mode = document.getElementById('coloringMode');
				const lock = document.getElementById('lockAfterMoving');
				const motion = document.getElementById('mindmapMotion');
				const layoutMode = document.getElementById('mindmapLayout');
				if (mode) {
					mode.value = String(state.preferences.coloringMode);
					mode.addEventListener('change', () => {
						state.preferences.coloringMode = Number(mode.value);
						persistPreferences(); renderColors(); draw();
					});
				}
				if (lock) {
					lock.checked = state.preferences.lockAfterMoving;
					lock.addEventListener('change', () => {
						state.preferences.lockAfterMoving = lock.checked;
						savedPositions.forEach(position => { if (position.kind === 'user') position.locked = lock.checked; });
						state.nodes.forEach(node => {
							if (savedPositions.get(keyFor(node))?.kind === 'user') {
								node.isFree = !lock.checked;
								node.isPinned = lock.checked;
							}
						});
						persistPositions();
						persistPreferences();
						if (isMotionActive() && state.nodes.some(node => node.isFree)) scheduleFrame();
						draw();
					});
				}
				if (motion) {
					motion.checked = state.preferences.motionEnabled;
					motion.addEventListener('change', () => {
						state.preferences.motionEnabled = motion.checked;
						persistPreferences();
						mindmap.render();
					});
				}
				if (layoutMode) {
					layoutMode.value = state.preferences.layoutMode;
					layoutMode.addEventListener('change', () => {
						state.preferences.layoutMode = layoutMode.value;
						savedPositions.clear();
						state.userAdjustedView = false;
						state.hasFitted = false;
						if (window.documentManager) window.documentManager.updatePositions({});
						persistPreferences();
						mindmap.render();
					});
				}
				renderColors();
			}
			const hadTree = !!state.tree;
			const wasTidy = state.tidyNext;
			const source = document.getElementById('textArea')?.value || '';
			const nextTree = window.mindmapParser.parse(source);
			const previousRecords = state.tree ? state.tree.nodes : state.nodeRecords;
			const identities = window.nodeIdentity.assignStableNodeIds(previousRecords, nextTree.nodes, state.nextNodeId);
			state.nodeRecords = identities.records;
			state.nextNodeId = identities.nextId;
			const selectedId = state.selectedNode && keyFor(state.selectedNode);
			state.selectedNode = selectedId ? nextTree.nodes.find(node => keyFor(node) === selectedId) || null : null;
			if (window.documentManager) window.documentManager.updateNodeIds(state.nodeRecords, state.nextNodeId);
			state.tree = nextTree;
			if (state.ctx) {
				const newNodes = layout(state.tree, wasTidy);
				startMotion();
				resize();
				if (hadTree && !wasTidy) {
					revealNewNodes(newNodes);
					if (isMotionActive() && newNodes.length) {
						const popStart = performance.now();
						newNodes.forEach(node => { node.popStart = popStart; });
						scheduleFrame();
					}
				}
			}
		},
		updateCanvasSize: resize,
		zoom(amount) { setZoom(state.zoom * (amount > 0 ? 1.1 : 0.9)); },
		setZoom,
		getZoomLevel() { return Math.round(state.zoom * 100); },
		fitToScreen() { state.userAdjustedView = false; state.hasFitted = false; resize(); },
		tidyUp() {
			savedPositions.clear();
			state.tidyNext = true;
			state.userAdjustedView = false;
			state.hasFitted = false;
			this.render();
		},
		toggleCollapse(node = state.selectedNode) {
			if (typeof node === 'string') node = state.tree && state.tree.nodes.find(item => keyFor(item) === node);
			if (!node || !node.children.length) return false;
			const key = keyFor(node);
			if (state.collapsed.has(key)) state.collapsed.delete(key); else state.collapsed.add(key);
			if (window.documentManager) window.documentManager.updateCollapsed(Object.fromEntries([...state.collapsed].map(item => [item, true])));
			this.render();
			return true;
		},
		expandAll() {
			state.collapsed.clear();
			if (window.documentManager) window.documentManager.updateCollapsed({});
			this.render();
		},
		createExportCanvas,
		exportSVG,
		lockAll() {
			state.preferences.lockAfterMoving = true;
			(state.tree ? state.tree.nodes : state.nodes).forEach(node => {
				if (Number.isFinite(node.x)) { node.targetX = node.x; node.targetY = node.y; }
				node.isFree = false;
				node.isPinned = true;
				const prior = savedPositions.get(keyFor(node)) || { x: node.targetX, y: node.targetY };
				savedPositions.set(keyFor(node), { ...prior, kind: 'user', locked: true });
			});
			persistPositions(); persistPreferences();
			if (isMotionActive() && state.nodes.some(node => node.isFree)) scheduleFrame();
			draw();
		},
		unlockAll() {
			state.preferences.lockAfterMoving = false;
			(state.tree ? state.tree.nodes : state.nodes).forEach(node => {
				if (Number.isFinite(node.x)) { node.targetX = node.x; node.targetY = node.y; }
				node.isFree = true;
				node.isPinned = false;
				const prior = savedPositions.get(keyFor(node)) || { x: node.targetX, y: node.targetY };
				savedPositions.set(keyFor(node), { ...prior, kind: 'user', locked: false });
			});
			persistPositions(); persistPreferences();
			if (isMotionActive() && state.nodes.some(node => node.isFree)) scheduleFrame();
			draw();
		},
		getCanvas() { return state.canvas; }
	};

	window.mindmap = mindmap;
	document.addEventListener('keydown', event => {
		if (!(event.ctrlKey || event.metaKey)) return;
		if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(state.zoom * 1.1); }
		else if (event.key === '-') { event.preventDefault(); setZoom(state.zoom * 0.9); }
		else if (event.key === '0') { event.preventDefault(); state.panX = state.panY = 0; setZoom(1); }
	});
	window.addEventListener('keydown', event => {
		if (event.key === 'Escape') state.pointer = null;
	});
	document.addEventListener('visibilitychange', () => {
		if (document.hidden) stopFrame();
		else if (isMotionActive() && (state.panTween || state.nodes.some(node => node.isFree || node.isFollowing))) scheduleFrame();
	});
}());
