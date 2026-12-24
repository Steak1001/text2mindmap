const test = require('node:test');
const assert = require('node:assert/strict');
const parser = require('../scripts/parser.js');

test('parses indentation, branches, and source offsets', () => {
  const parsed = parser.parse('Home\n  Work\n    Plan\n  Home');
  assert.equal(parsed.root.label, 'Home');
  assert.deepEqual(parsed.root.children.map(node => node.label), ['Work', 'Home']);
  assert.equal(parsed.root.children[0].children[0].level, 2);
	assert.equal(parsed.root.children[1].sourceStart, 21);
});

test('parses labelled connections without changing the node label', () => {
  const parsed = parser.parse('Root\n  (causes) Result');
  assert.equal(parsed.root.children[0].label, 'Result');
  assert.equal(parsed.root.children[0].linkLabel, 'causes');
});

test('normalizes CRLF and tabs while ignoring blank lines', () => {
  const parsed = parser.parse('Root\r\n\tChild\r\n\r\n');
  assert.equal(parsed.root.children[0].label, 'Child');
  assert.equal(parsed.root.children[0].indent, 4);
  assert.equal(parsed.nodes.length, 2);
});
