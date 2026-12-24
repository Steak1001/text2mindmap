const test = require('node:test');
const assert = require('node:assert/strict');
const { createDocument, createDocumentManager } = require('../scripts/documents.js');
const { createRecentDocumentStore } = require('../scripts/recent_document_store.js');

function harness(initial = {}) {
  const data = new Map(Object.entries(initial));
  const legacy = new Map();
  const applied = [];
  const cleared = [];
  const manager = createDocumentManager({
    storage: { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value) },
    getLegacy: key => legacy.get(key),
    setLegacy: (key, value) => legacy.set(key, value),
    applyDocument: document => applied.push(structuredClone(document)),
    clearHistory: text => cleared.push(text)
  });
  return { manager, data, legacy, applied, cleared };
}

test('New and Open load a single document and clear undo history each time', () => {
  const h = harness();
  const first = h.manager.loadDocument(createDocument('Untitled Document', 'old text', 'one'));
  const second = h.manager.loadDocument(createDocument('Untitled Document', 'opened text', 'two'));
  assert.equal(first.id, 'one');
  assert.equal(second.id, 'two');
  assert.deepEqual(h.cleared, ['old text', 'opened text']);
  assert.equal(h.manager.getCurrent().text, 'opened text');
});

test('document positions and text survive reload and remain scoped to their document', () => {
  const h = harness();
  const documentA = createDocument('Untitled Document', 'A\n  child', 'a');
  documentA.positions = { 'A#0': { x: 10, y: 20, locked: true } };
  h.manager.loadDocument(documentA);
  h.manager.updateText('A updated\n  child');
  h.manager.persistNow();
  const savedA = JSON.parse(h.data.get(h.manager.storageKey));
  h.manager.loadDocument(createDocument('Untitled Document', 'B', 'b'));
  h.manager.loadDocument(savedA);
  assert.equal(h.manager.getCurrent().text, 'A updated\n  child');
  assert.deepEqual(h.manager.getCurrent().positions['A#0'], { x: 10, y: 20, locked: true });
  const reloaded = harness({ [h.manager.storageKey]: h.data.get(h.manager.storageKey) });
  reloaded.manager.loadDocument(reloaded.manager.initialize());
  assert.equal(reloaded.manager.getCurrent().text, 'A updated\n  child');
  assert.deepEqual(reloaded.manager.getCurrent().positions['A#0'], { x: 10, y: 20, locked: true });
  h.manager.loadDocument(createDocument('Untitled Document', 'B', 'b'));
  const documentB = h.manager.getCurrent();
  assert.equal(documentB.id, 'b');
  assert.deepEqual(documentB.positions, {});
});

test('same-title recent documents have separate stable IDs', () => {
  const first = createDocument('Untitled Document', 'one');
  const second = createDocument('Untitled Document', 'two');
  assert.notEqual(first.id, second.id);
  const data = new Map();
  const store = createRecentDocumentStore({ getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value) });
  store.add(first);
  store.add(second);
  assert.equal(store.getList().length, 2);
  assert.equal(store.load(first.id).text, 'one');
  assert.equal(store.load(second.id).text, 'two');
});
