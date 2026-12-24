// Parse indented text into a tree while retaining source positions for editor navigation.
const mindmapParser = {
	parse(source) {
		const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
		const roots = [];
		const stack = [];
		const nodes = [];
		const tabs = 4;
		const lineStarts = [];
		let sourceOffset = 0;
		lines.forEach(line => { lineStarts.push(sourceOffset); sourceOffset += line.length + 1; });

		lines.forEach((line, lineIndex) => {
			if (!line.trim()) return;
			const prefix = line.match(/^[\t ]*/)[0];
			const indent = [...prefix].reduce((level, char) => level + (char === '\t' ? tabs : 1), 0);
			const raw = line.slice(prefix.length).trim();
			const linkMatch = raw.match(/^\(([^)]+)\)\s*(.*)$/);
			const node = {
				label: linkMatch ? linkMatch[2] : raw,
				sourceLine: line,
				linkLabel: linkMatch ? linkMatch[1] : '',
				lineIndex,
				sourceStart: lineStarts[lineIndex],
				indent,
				level: 0,
				branch: 0,
				children: [],
				parent: null
			};

			while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
			if (stack.length) {
				node.parent = stack[stack.length - 1];
				node.parent.children.push(node);
			} else {
				roots.push(node);
			}
			stack.push(node);
			nodes.push(node);
		});

		if (roots.length > 1) {
			const root = roots[0];
			roots.slice(1).forEach(node => {
				node.parent = root;
				node.level = 1;
				root.children.push(node);
			});
			roots.length = 1;
		}

		const root = roots[0] || null;
		if (root) {
			root.level = 0;
			root.branch = 0;
			const assign = (node, branch) => node.children.forEach((child, index) => {
				child.level = node.level + 1;
				child.branch = node === root ? index + 1 : branch;
				assign(child, child.branch);
			});
			assign(root, 0);
		}
		return { root, nodes, lines };
	}
};

if (typeof module !== 'undefined' && module.exports) module.exports = mindmapParser;
if (typeof window !== 'undefined') window.mindmapParser = mindmapParser;
