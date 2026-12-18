import { describe, expect, it } from 'vitest';
import {
  buildMaskStarsPatch,
  getBoxListVisual,
  getUniformSelectionAttr,
  getUniformSelectionMode,
  isColorFillMode,
  isSolidColorMode,
  resolveColorSelectionPatch,
  resolveSolidColorMode,
} from '../src/lib/redact/fill';
import type { RedactionBox } from '../src/lib/types';

describe('Redaction UI fill & multi-select helpers', () => {
  it('clears solid black carry-over color when switching a box to * Mask', () => {
    const patch = buildMaskStarsPatch('*');
    expect(patch).toEqual({
      mode: 'mask-stars',
      maskChar: '*',
      color: undefined,
    });
    expect('color' in patch).toBe(true);
  });

  it('preserves pattern mode on color updates while resolving solid white/black cleanly', () => {
    expect(resolveColorSelectionPatch('#1E3A8A', 'pattern')).toEqual({
      mode: 'pattern',
      color: '#1e3a8a',
    });
    expect(resolveColorSelectionPatch('#FFFFFF', 'solid-black')).toEqual({
      mode: 'solid-white',
      color: '#ffffff',
    });
    expect(resolveColorSelectionPatch('#334155', 'solid-white')).toEqual({
      mode: 'solid-black',
      color: '#334155',
    });
    expect(resolveSolidColorMode('#ffffff')).toBe('solid-white');
    expect(resolveSolidColorMode('#0f172a')).toBe('solid-black');
  });

  it('distinguishes solid color swatches from pattern/erase/blur/mask modes', () => {
    expect(isSolidColorMode('solid-black')).toBe(true);
    expect(isSolidColorMode('solid-white')).toBe(true);
    expect(isSolidColorMode('pattern')).toBe(false);
    expect(isSolidColorMode('auto-bg')).toBe(false);
    expect(isSolidColorMode('mask-stars')).toBe(false);
    expect(isSolidColorMode('pixelate')).toBe(false);

    expect(isColorFillMode('pattern')).toBe(true);
    expect(isColorFillMode('auto-bg')).toBe(false);
    expect(isColorFillMode('mask-stars')).toBe(false);
  });

  it('resolves shared mode and attributes across uniform multi-box selections', () => {
    const blurBoxes: RedactionBox[] = [
      { id: '1', x: 0.1, y: 0.1, width: 0.2, height: 0.1, mode: 'pixelate', blurVariant: 'smooth', blurBlockSize: 30 },
      { id: '2', x: 0.4, y: 0.1, width: 0.2, height: 0.1, mode: 'pixelate', blurVariant: 'smooth', blurBlockSize: 30 },
    ];
    expect(getUniformSelectionMode(blurBoxes)).toBe('pixelate');
    expect(getUniformSelectionAttr(blurBoxes, (b) => b.blurVariant)).toBe('smooth');
    expect(getUniformSelectionAttr(blurBoxes, (b) => b.blurBlockSize)).toBe(30);

    const mixedBoxes: RedactionBox[] = [
      blurBoxes[0],
      { id: '3', x: 0.1, y: 0.3, width: 0.2, height: 0.1, mode: 'auto-bg' },
    ];
    expect(getUniformSelectionMode(mixedBoxes)).toBeNull();
    expect(getUniformSelectionMode([])).toBeNull();
  });

  it('returns distinct non-black list visuals for Erase, Mask, Pattern, and Blur boxes', () => {
    expect(getBoxListVisual({ id: '1', x: 0, y: 0, width: 0.2, height: 0.1, mode: 'auto-bg' })).toEqual({
      swatchKind: 'erase',
      fillColor: '#ffffff',
      maskChar: '*',
      metaLabel: 'Erase · Match paper',
    });
    expect(
      getBoxListVisual({ id: '2', x: 0, y: 0, width: 0.2, height: 0.1, mode: 'mask-stars', maskChar: 'X' })
    ).toEqual({
      swatchKind: 'mask',
      fillColor: '#ffffff',
      maskChar: 'X',
      metaLabel: 'Mask · XXXX',
    });
    expect(
      getBoxListVisual({
        id: '3',
        x: 0,
        y: 0,
        width: 0.2,
        height: 0.1,
        mode: 'pattern',
        patternVariant: 'grid',
        color: '#1e3a8a',
      }).swatchKind
    ).toBe('pattern');
  });
});
