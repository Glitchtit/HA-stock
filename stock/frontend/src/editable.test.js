// Run with `npm test` (node's built-in test runner; no extra dependencies).
// Plain objects stand in for DOM nodes — isEditable only reads tagName/type/
// isContentEditable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isEditable } from './editable.js';

// --- inputs that take focus but are not typed into --------------------------

test('checkbox, radio and button inputs are not editable', () => {
  assert.equal(isEditable({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'radio' }), false);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'button' }), false);
});

test('the other non-text input types are not editable', () => {
  assert.equal(isEditable({ tagName: 'INPUT', type: 'submit' }), false);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'reset' }), false);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'file' }), false);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'color' }), false);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'image' }), false);
});

// --- inputs the user types into ---------------------------------------------

test('text-like inputs are editable, whatever the type is cased', () => {
  assert.equal(isEditable({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'number' }), true);
  assert.equal(isEditable({ tagName: 'INPUT', type: 'CHECKBOX' }), false);
});

test('an input without a type is editable (it defaults to text)', () => {
  assert.equal(isEditable({ tagName: 'INPUT' }), true);
  assert.equal(isEditable({ tagName: 'INPUT', type: '' }), true);
});

// --- other nodes ------------------------------------------------------------

test('a textarea and a contenteditable element are editable', () => {
  assert.equal(isEditable({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditable({ tagName: 'DIV', isContentEditable: true }), true);
});

test('anything else is not editable', () => {
  assert.equal(isEditable({ tagName: 'DIV' }), false);
  assert.equal(isEditable({ tagName: 'BODY' }), false);
  assert.equal(isEditable(null), false);
  assert.equal(isEditable(undefined), false);
});