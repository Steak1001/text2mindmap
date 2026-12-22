// Lightweight Canvas 2D mind map renderer. No force simulation or canvas framework.
(function() {
	const palette = ['#3f3a3a', '#2365ba', '#16a85a', '#db482b', '#d58a12', '#365c8e', '#31975a', '#c2583f', '#9d793f', '#777777'];
	const state = { canvas: null, ctx: null, nodes: [], links: [], width: 0, height: 0, zoom: 1, panX: 0, panY: 0, pointer: null, preferences: null, frame: 0, settleUntil: 0, lastTick: 0, hasFitted: false, userAdjustedView: false };
	const savedPositions = new Map();
	const keyFor = node => `line:${node.lineIndex}`;

	function readPreferences() {
		const defaults = { coloringMode: 2, lockAfterMoving: true, motionEnabled: true, colors: palette.slice() };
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
		const width = Math.min(maxWidth, Math.max(20, ...lines.map(text => state.ctx.measureText(text).width))) + 20;
		return { width, height: lines.length * (fontSize + 2) + 10, fontSize, lines };
	}

	function layout(tree) {
		if (!tree.root) return;
		function leafCount(node) {
			node.leaves = node.children.length ? node.children.reduce((sum, child) => sum + leafCount(child), 0) : 1;
			return node.leaves;
		}
		leafCount(tree.root);
		const place = (node, start, end) => {
			const saved = savedPositions.get(keyFor(node));
			if (saved) {
				node.targetX = saved.x;
				node.targetY = saved.y;
				node.isFree = saved.locked === false;
				node.isPinned = saved.locked !== false;
			} else if (node === tree.root) {
				node.targetX = 0;
				node.targetY = 0;
			} else {
				const angle = (start + end) / 2;
				const radius = Math.max(150, tree.root.leaves * 20) + 150 * (node.level - 1);
				node.targetX = Math.cos(angle) * radius;
				node.targetY = Math.sin(angle) * radius;
			}
			const box = measureNode(node);
			node.width = box.width;
			node.height = box.height;
			node.fontSize = box.fontSize;
			node.lines = box.lines;
			state.nodes.push(node);
			let cursor = start;
			node.children.forEach(child => {
				const span = (end - start) * child.leaves / node.leaves;
				place(child, cursor, cursor + span);
				cursor += span;
				state.links.push({
					source: node,
					target: child,
					label: child.linkLabel,
					restLength: Math.hypot(child.targetX - node.targetX, child.targetY - node.targetY)
				});
			});
		};
		place(tree.root, -Math.PI, Math.PI);
	}

	function isMotionActive() {
		return state.preferences.motionEnabled && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
	}

	function startMotion(previousNodes) {
		if (!state.nodes.length) {
			if (state.frame) cancelAnimationFrame(state.frame);
			state.frame = 0;
			draw();
			return;
		}
		const now = performance.now();
		const reducedMotion = !isMotionActive();
		state.nodes.forEach(node => {
			const previous = previousNodes.get(keyFor(node));
			if (previous) {
				node.x = previous.x;
				node.y = previous.y;
				node.vx = (previous.vx || 0) * 0.52 + (reducedMotion ? 0 : (Math.random() - 0.5) * 2.8);
				node.vy = (previous.vy || 0) * 0.52 + (reducedMotion ? 0 : (Math.random() - 0.5) * 2.8);
			} else if (node.parent) {
				// New nodes bounce around their final slot instead of flying out from the root.
				node.x = node.targetX + (reducedMotion ? 0 : (Math.random() - 0.5) * 16);
				node.y = node.targetY + (reducedMotion ? 0 : (Math.random() - 0.5) * 16);
				node.vx = reducedMotion ? 0 : (Math.random() - 0.5) * 4;
				node.vy = reducedMotion ? 0 : (Math.random() - 0.5) * 4;
			} else {
				node.x = node.targetX;
				node.y = node.targetY;
				node.vx = node.vy = 0;
			}
			node.floatPhase = node.floatPhase || Math.random() * Math.PI * 2;
			node.floatX = node.floatY = 0;
		});
		state.settleUntil = now + (reducedMotion ? 0 : 1250);
		if (!state.frame) {
			state.lastTick = now;
			state.frame = requestAnimationFrame(animate);
		}
	}

	function animate(now) {
		state.frame = 0;
		const reducedMotion = !isMotionActive();
		const delta = Math.min(2, Math.max(0.25, (now - (state.lastTick || now)) / 16.67));
		state.lastTick = now;
		let energy = 0;
		if (now < state.settleUntil && !reducedMotion) {
			state.nodes.forEach(node => {
				if (state.pointer?.draggingNodes?.has(node) || node.isPinned) return;
				node.vx = (node.vx + (node.targetX - node.x) * 0.038 * delta) * Math.pow(0.79, delta);
				node.vy = (node.vy + (node.targetY - node.y) * 0.038 * delta) * Math.pow(0.79, delta);
				node.x += node.vx * delta;
				node.y += node.vy * delta;
			});
			state.links.forEach(link => {
				const dx = link.target.x - link.source.x;
				const dy = link.target.y - link.source.y;
				const distance = Math.hypot(dx, dy) || 1;
				const force = (distance - link.restLength) * 0.012 * delta;
				const forceX = dx / distance * force;
				const forceY = dy / distance * force;
				if (!link.source.isPinned && !state.pointer?.draggingNodes?.has(link.source)) {
					link.source.vx += forceX;
					link.source.vy += forceY;
				}
				if (!link.target.isPinned && !state.pointer?.draggingNodes?.has(link.target)) {
					link.target.vx -= forceX;
					link.target.vy -= forceY;
				}
			});
			const cellSize = 280;
			const maxDimension = state.nodes.reduce((max, node) => Math.max(max, node.width, node.height), 0);
			const buckets = new Map();
			state.nodes.forEach((node, index) => {
				const cellX = Math.floor(node.x / cellSize), cellY = Math.floor(node.y / cellSize);
				const key = `${cellX},${cellY}`;
				if (!buckets.has(key)) buckets.set(key, []);
				buckets.get(key).push(index);
			});
			state.nodes.forEach((a, left) => {
				const cellX = Math.floor(a.x / cellSize), cellY = Math.floor(a.y / cellSize);
				const range = Math.ceil((Math.max(a.width, a.height) + maxDimension) / (2 * cellSize));
				for (let offsetX = -range; offsetX <= range; offsetX++) {
					for (let offsetY = -range; offsetY <= range; offsetY++) {
						const candidates = buckets.get(`${cellX + offsetX},${cellY + offsetY}`) || [];
						candidates.forEach(right => {
							if (right <= left) return;
							const b = state.nodes[right];
							const dx = b.x - a.x, dy = b.y - a.y;
							const overlapX = (a.width + b.width) / 2 + 8 - Math.abs(dx);
							const overlapY = (a.height + b.height) / 2 + 8 - Math.abs(dy);
							if (overlapX > 0 && overlapY > 0) {
								const forceX = Math.sign(dx || 1) * Math.min(0.8, overlapX * 0.012) * delta;
								const forceY = Math.sign(dy || 1) * Math.min(0.8, overlapY * 0.012) * delta;
								if (a.level && !a.isPinned && !state.pointer?.draggingNodes?.has(a)) { a.vx -= forceX; a.vy -= forceY; }
								if (b.level && !b.isPinned && !state.pointer?.draggingNodes?.has(b)) { b.vx += forceX; b.vy += forceY; }
							}
						});
					}
				}
			});
		}
		state.nodes.forEach(node => {
			energy += Math.abs(node.vx || 0) + Math.abs(node.vy || 0);
			if (state.pointer?.draggingNodes?.has(node)) {
				node.floatX = node.floatY = 0;
				return;
			}
			const phase = now * 0.00075 + node.floatPhase;
			const amplitude = reducedMotion || node.isPinned ? 0 : (node.isFree ? 7 : (now < state.settleUntil ? 0.18 : 0.72));
			node.floatX = Math.sin(phase) * amplitude;
			node.floatY = Math.cos(phase * 0.83) * amplitude;
		});
		draw();
		if (!reducedMotion || (now < state.settleUntil && energy > 0.05)) state.frame = requestAnimationFrame(animate);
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
			const x = nodeX - node.width / 2;
			const y = nodeY - node.height / 2;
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
			const firstY = nodeY - (node.lines.length - 1) * lineHeight / 2;
			node.lines.forEach((line, index) => ctx.fillText(line, nodeX, firstY + index * lineHeight));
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
			const point = worldPoint(event);
			const node = hitTest(point);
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
				state.settleUntil = performance.now() + 900;
			} else {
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
						locked: shouldPin
					});
				});
			}
			state.pointer = null;
			state.canvas.style.cursor = 'move';
		};
		state.canvas.addEventListener('pointerup', finish);
		state.canvas.addEventListener('pointercancel', finish);
		state.canvas.addEventListener('wheel', event => {
			event.preventDefault();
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

	const mindmap = {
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
						savedPositions.forEach(position => { position.locked = lock.checked; });
						state.nodes.forEach(node => {
							if (savedPositions.has(keyFor(node))) {
								node.isFree = !lock.checked;
								node.isPinned = lock.checked;
							}
						});
						persistPreferences();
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
				renderColors();
			}
			const previousNodes = new Map(state.nodes.map(node => [keyFor(node), { x: node.x, y: node.y, vx: node.vx, vy: node.vy }]));
			const source = document.getElementById('textArea')?.value || '';
			state.tree = window.mindmapParser.parse(source);
			state.nodes = [];
			state.links = [];
			if (state.ctx) {
				layout(state.tree);
				if (!previousNodes.size && state.nodes.length) state.hasFitted = false;
				startMotion(previousNodes);
			}
			resize();
		},
		updateCanvasSize: resize,
		zoom(amount) { setZoom(state.zoom * (amount > 0 ? 1.1 : 0.9)); },
		setZoom,
		getZoomLevel() { return Math.round(state.zoom * 100); },
		lockAll() {
			state.preferences.lockAfterMoving = true;
			state.nodes.forEach(node => {
				node.targetX = node.x;
				node.targetY = node.y;
				node.isFree = false;
				node.isPinned = true;
				savedPositions.set(keyFor(node), { x: node.x, y: node.y, locked: true });
			});
			persistPreferences(); draw();
		},
		unlockAll() {
			state.preferences.lockAfterMoving = false;
			state.nodes.forEach(node => {
				node.targetX = node.x;
				node.targetY = node.y;
				node.isFree = true;
				node.isPinned = false;
				savedPositions.set(keyFor(node), { x: node.x, y: node.y, locked: false });
			});
			persistPreferences(); draw();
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
}());
