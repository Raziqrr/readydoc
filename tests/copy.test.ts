import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMMON_COPY } from '../src/copy/common';

const COMPONENTS = 'src/components';

/** Every plain text in a copy object, however deep. Messages with values are functions and are left out. */
function textsOf(copy: object): string[] {
  return Object.values(copy).flatMap((value) => {
    if (typeof value === 'string') return [value];
    return typeof value === 'object' && value !== null ? textsOf(value) : [];
  });
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Finds a text typed as a whole string or as the whole text of an element. */
function typedAgain(source: string, text: string): boolean {
  const t = escapeRegExp(text);
  return new RegExp(`(['"\`])${t}\\1|>\\s*${t}\\s*<`).test(source);
}

describe('shared wording', () => {
  it('is typed once, in src/copy/common.ts, so that names cannot drift apart', () => {
    const repeated = readdirSync(COMPONENTS)
      .filter((file) => file.endsWith('.tsx'))
      // Its words are part of a drawn example, not controls of the tool.
      .filter((file) => file !== 'IntakeSpecimenPreview.tsx')
      .flatMap((file) => {
        const source = readFileSync(`${COMPONENTS}/${file}`, 'utf8');
        return textsOf(COMMON_COPY)
          .filter((text) => typedAgain(source, text))
          .map((text) => `${file}: ${text}`);
      });
    expect(repeated).toEqual([]);
  });

  it('notices a repeated text in either form', () => {
    expect(typedAgain(`<button title="Apply crop">`, 'Apply crop')).toBe(true);
    expect(typedAgain('<button>\n  Apply crop\n</button>', 'Apply crop')).toBe(true);
    expect(typedAgain('<p>Apply crop first</p>', 'Apply crop')).toBe(false);
  });
});
