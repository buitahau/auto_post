/**
 * Length in Unicode code points. Every length check on post text (runner,
 * editor, publish) uses this, never `text.length` (UTF-16 units).
 */
export function countChars(text: string): number {
  return [...text].length
}
