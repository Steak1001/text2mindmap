const test = require('node:test');
const assert = require('node:assert/strict');
const { placeRadial, boxesOverlap, segmentsCross } = require('../scripts/radial_placement.js');
const { assignStableNodeIds } = require('../scripts/node_identity.js');

test('adding ten nodes one at a time preserves old positions and avoids box overlap', () => {
  const nodes = [{ id: 'root', parentId: null, width: 120, height: 40 }];
  let positions = placeRadial(nodes);
  for (let count = 1; count <= 10; count++) {
    const previous = structuredClone(positions);
    nodes.push({ id: `child-${count}`, parentId: 'root', width: 104, height: 32 });
    positions = placeRadial(nodes, positions);
    for (const [id, point] of Object.entries(previous)) assert.deepEqual(positions[id], point);
    for (let left = 0; left < nodes.length; left++) {
      assert.equal(positions[nodes[left].id].kind, 'auto');
      for (let right = left + 1; right < nodes.length; right++) {
        assert.equal(boxesOverlap(
          { ...positions[nodes[left].id], width: nodes[left].width, height: nodes[left].height },
          { ...positions[nodes[right].id], width: nodes[right].width, height: nodes[right].height }
        ), false, `${nodes[left].id} overlaps ${nodes[right].id}`);
      }
    }
  }
});

test('new branches avoid crossing existing connector lines', () => {
  const nodes = [
    { id: 'root', parentId: null, width: 100, height: 30 },
    { id: 'a', parentId: 'root', width: 80, height: 30 },
    { id: 'b', parentId: 'root', width: 80, height: 30 },
    { id: 'a1', parentId: 'a', width: 80, height: 30 },
    { id: 'a2', parentId: 'a', width: 80, height: 30 },
    { id: 'b1', parentId: 'b', width: 80, height: 30 },
    { id: 'b2', parentId: 'b', width: 80, height: 30 }
  ];
  const positions = placeRadial(nodes);
  const edges = nodes.filter(node => node.parentId).map(node => ({ parentId: node.parentId, id: node.id }));
  for (let left = 0; left < edges.length; left++) {
    for (let right = left + 1; right < edges.length; right++) {
      const a = edges[left], b = edges[right];
      if (a.parentId === b.parentId || a.id === b.parentId || b.id === a.parentId) continue;
      assert.equal(segmentsCross(positions[a.parentId], positions[a.id], positions[b.parentId], positions[b.id]), false);
    }
  }
});

test('a new child is placed beside its parent with a 40 to 70 pixel edge gap', () => {
  const nodes = [
    { id: 'root', parentId: null, width: 120, height: 40 },
    { id: 'branch', parentId: 'root', width: 100, height: 32 },
    { id: 'leaf', parentId: 'branch', width: 80, height: 28 }
  ];
  const positions = placeRadial(nodes);
  const parent = positions.branch, child = positions.leaf;
  const distance = Math.hypot(child.x - parent.x, child.y - parent.y);
  const angle = Math.atan2(child.y - parent.y, child.x - parent.x);
  const parentExtent = (nodes[1].width * Math.abs(Math.cos(angle)) + nodes[1].height * Math.abs(Math.sin(angle))) / 2;
  const childExtent = (nodes[2].width * Math.abs(Math.cos(angle)) + nodes[2].height * Math.abs(Math.sin(angle))) / 2;
  const gap = distance - parentExtent - childExtent;
  assert.ok(gap >= 40 && gap <= 70, `got ${gap}px gap`);
  const grandparent = positions.root;
  const outwardDot = (parent.x - grandparent.x) * (child.x - parent.x) + (parent.y - grandparent.y) * (child.y - parent.y);
  assert.ok(outwardDot > 0, 'child should be on the outward side of its parent');
});

test('root branches alternate sides and later siblings stay beside the previous sibling', () => {
  const rootBranches = [
    { id: 'root', parentId: null, width: 100, height: 36 },
    { id: 'east', parentId: 'root', width: 80, height: 30 },
    { id: 'west', parentId: 'root', width: 80, height: 30 }
  ];
  const rootPositions = placeRadial(rootBranches);
  assert.ok(rootPositions.east.x > rootPositions.root.x);
  assert.ok(rootPositions.west.x < rootPositions.root.x);

  const siblings = [
    { id: 'root', parentId: null, width: 100, height: 36 },
    { id: 'branch', parentId: 'root', width: 80, height: 30 },
    { id: 'first', parentId: 'branch', width: 80, height: 30 },
    { id: 'second', parentId: 'branch', width: 80, height: 30 }
  ];
  const siblingPositions = placeRadial(siblings);
  const parent = siblingPositions.branch;
  const firstAngle = Math.atan2(siblingPositions.first.y - parent.y, siblingPositions.first.x - parent.x);
  const secondAngle = Math.atan2(siblingPositions.second.y - parent.y, siblingPositions.second.x - parent.x);
  const difference = Math.abs(Math.atan2(Math.sin(secondAngle - firstAngle), Math.cos(secondAngle - firstAngle)));
  assert.ok(difference < Math.PI / 3, `siblings should be adjacent; angle difference was ${difference}`);
});

test('placement is deterministic for the same tree', () => {
  const nodes = [
    { id: 'root', parentId: null, width: 100, height: 40 },
    { id: 'a', parentId: 'root', width: 90, height: 30 },
    { id: 'b', parentId: 'root', width: 90, height: 30 },
    { id: 'a1', parentId: 'a', width: 70, height: 28 }
  ];
  assert.deepEqual(placeRadial(nodes), placeRadial(nodes));
});

test('stable IDs survive renames and lines inserted above existing nodes', () => {
  const parse = lines => {
    const nodes = [];
    for (const [index, [level, sourceLine]] of lines.entries()) {
      const parent = level ? [...nodes].reverse().find(node => node.level === level - 1) : null;
      const node = { level, sourceLine, parent, index };
      nodes.push(node);
    }
    return nodes;
  };
  const before = parse([[0, 'Root'], [1, '  A'], [1, '  B'], [2, '    Leaf']]);
  const first = assignStableNodeIds([], before);
  const renamed = parse([[0, 'Root renamed'], [1, '  A'], [1, '  B'], [2, '    Leaf']]);
  const second = assignStableNodeIds(first.records, renamed, first.nextId);
  assert.deepEqual(second.nodes.map(node => node.id), first.nodes.map(node => node.id));
  const inserted = parse([[0, 'Root renamed'], [1, '  New'], [1, '  A'], [1, '  B'], [2, '    Leaf']]);
  const third = assignStableNodeIds(second.records, inserted, second.nextId);
  assert.equal(third.nodes[2].id, second.nodes[1].id);
  assert.equal(third.nodes[3].id, second.nodes[2].id);
  assert.equal(third.nodes[4].id, second.nodes[3].id);
  assert.notEqual(third.nodes[1].id, third.nodes[2].id);
});
