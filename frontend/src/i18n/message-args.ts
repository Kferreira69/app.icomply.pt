import { parse, TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';

/**
 * The variables and rich-text tags a message uses, sorted, e.g. ['<b>', '{count}'].
 * `null` when the text is not a valid ICU message.
 * A correction of a text must give the same list as the text it replaces.
 */
export function messageArgs(text: string): string[] | null {
  const found = new Set<string>();
  const walk = (elements: MessageFormatElement[]) => {
    for (const el of elements) {
      if (el.type === TYPE.literal || el.type === TYPE.pound) continue;
      if (el.type === TYPE.tag) {
        found.add(`<${el.value}>`);
        walk(el.children);
        continue;
      }
      found.add(`{${el.value}}`);
      if (el.type === TYPE.select || el.type === TYPE.plural) Object.values(el.options).forEach(o => walk(o.value));
    }
  };
  try {
    walk(parse(text));
  } catch {
    return null;
  }
  return [...found].sort();
}

/** True when `next` can take the place of `original` without breaking the screen that shows it. */
export function canReplace(original: string, next: string): boolean {
  if (!next.trim()) return false;
  const expected = messageArgs(original);
  // a text that is not ICU itself (read raw by the code) has no variables to keep
  if (expected === null) return true;
  const actual = messageArgs(next);
  return actual !== null && actual.join() === expected.join();
}
