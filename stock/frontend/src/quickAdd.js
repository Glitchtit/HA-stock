// Decides whether the quick-add box may be cleared after a note was submitted.
// `add` resolves to true when the note reached the shopping list; on false or
// a rejection the typed text must stay in the box so it is not lost.
export async function submitNote(text, add) {
  try {
    return (await add(text)) === true;
  } catch {
    return false;
  }
}
