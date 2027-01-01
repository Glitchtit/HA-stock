// Is `node` a field the user is typing in? Used by HardwareScanInput to decide
// whether to hold focus (and whether a document-level keydown is part of a
// scan). Only real text fields count: an <input type="checkbox"> keeps focus
// after a tap, and the scanner's keys must still reach the scan input.

// Input types that take focus but are not typed into.
const NOT_TEXT_INPUT_TYPES = new Set([
  'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'image',
]);

export function isEditable(node) {
  if (node?.tagName === 'TEXTAREA') return true;
  if (node?.isContentEditable) return true;
  if (node?.tagName === 'INPUT') return !NOT_TEXT_INPUT_TYPES.has((node.type || 'text').toLowerCase());
  return false;
}
