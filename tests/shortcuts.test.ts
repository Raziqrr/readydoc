import { describe, expect, it } from 'vitest';
import {
  isActivationControlTarget,
  isArrowControlTarget,
  isEditableTarget,
  resolveStudioShortcutAction,
  type ShortcutKeyInput,
  type ShortcutTargetContext,
  type StudioShortcutState,
} from '../src/lib/shortcuts';
import { computePiiChipPlacements, type ProjectedPiiSuggestion } from '../src/lib/pii/projection';
import { buildLayerForStyle, getDefaultWatermarkPos } from '../src/lib/presets';

function makeKey(overrides: Partial<ShortcutKeyInput> = {}): ShortcutKeyInput {
  return {
    key: 'w',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    repeat: false,
    isComposing: false,
    ...overrides,
  };
}

function makeTarget(overrides: Partial<ShortcutTargetContext> = {}): ShortcutTargetContext {
  return {
    isEditable: false,
    isActivationControl: false,
    isArrowControl: false,
    insideStudioOrBody: true,
    hasTextSelection: false,
    isCanvasFocused: false,
    isPointerOverCanvas: false,
    ...overrides,
  };
}

function makeState(overrides: Partial<StudioShortcutState> = {}): StudioShortcutState {
  return {
    hasPages: true,
    toolMode: 'redact',
    selectedCount: 1,
    pageRedactionCount: 2,
    eyedropperActive: false,
    shortcutsHelpOpen: false,
    hasBlockingModal: false,
    exporting: false,
    ingesting: false,
    pageCount: 3,
    ...overrides,
  };
}

describe('Studio keyboard shortcuts classifier', () => {
  it('switches modes, Hide tools, rotation, zoom, and pages', () => {
    expect(resolveStudioShortcutAction(makeKey({ key: 'w' }), makeTarget(), makeState())).toEqual({
      type: 'switch-mode',
      mode: 'preview',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: 'h' }), makeTarget(), makeState())).toEqual({
      type: 'switch-mode',
      mode: 'redact',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: 'c' }), makeTarget(), makeState())).toEqual({
      type: 'switch-mode',
      mode: 'crop',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: 'v' }), makeTarget(), makeState())).toEqual({
      type: 'set-redact-tool',
      tool: 'select',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: 'b' }), makeTarget(), makeState())).toEqual({
      type: 'set-redact-tool',
      tool: 'draw',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: 'p' }), makeTarget(), makeState())).toEqual({
      type: 'set-redact-tool',
      tool: 'pan',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: 'i' }), makeTarget(), makeState())).toEqual({
      type: 'toggle-eyedropper',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: 'q' }), makeTarget(), makeState())).toEqual({
      type: 'rotate',
      delta: -90,
    });
    expect(resolveStudioShortcutAction(makeKey({ key: 'e' }), makeTarget(), makeState())).toEqual({
      type: 'rotate',
      delta: 90,
    });
    expect(resolveStudioShortcutAction(makeKey({ key: '=' }), makeTarget(), makeState())).toEqual({
      type: 'zoom',
      op: 'in',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: '-' }), makeTarget(), makeState())).toEqual({
      type: 'zoom',
      op: 'out',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: '0' }), makeTarget(), makeState())).toEqual({
      type: 'zoom',
      op: 'reset',
    });
    expect(resolveStudioShortcutAction(makeKey({ key: '[' }), makeTarget(), makeState())).toEqual({
      type: 'step-page',
      dir: -1,
    });
    expect(resolveStudioShortcutAction(makeKey({ key: ']' }), makeTarget(), makeState())).toEqual({
      type: 'step-page',
      dir: 1,
    });
  });

  it('guards editable inputs, IME composition, Alt chords, outside-studio focus, and repeat keys', () => {
    expect(
      resolveStudioShortcutAction(makeKey({ key: 'w' }), makeTarget({ isEditable: true }), makeState())
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(makeKey({ key: 'w', isComposing: true }), makeTarget(), makeState())
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(makeKey({ key: 'ArrowLeft', altKey: true }), makeTarget(), makeState())
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'w' }),
        makeTarget({ insideStudioOrBody: false }),
        makeState()
      )
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(makeKey({ key: 'd', ctrlKey: true, repeat: true }), makeTarget(), makeState())
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(makeKey({ key: 'q', repeat: true }), makeTarget(), makeState())
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(makeKey({ key: 'ArrowRight', repeat: true }), makeTarget(), makeState())
    ).toEqual({ type: 'nudge', dx: 0.01, dy: 0 });
  });

  it('protects browser text Ctrl+A, empty-selection Ctrl+D bookmark, and native button/slider controls', () => {
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'a', ctrlKey: true }),
        makeTarget({ hasTextSelection: true }),
        makeState()
      )
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'a', ctrlKey: true }),
        makeTarget(),
        makeState({ toolMode: 'preview' })
      )
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(makeKey({ key: 'a', ctrlKey: true }), makeTarget(), makeState())
    ).toEqual({ type: 'select-all-boxes' });

    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'd', ctrlKey: true }),
        makeTarget(),
        makeState({ selectedCount: 0 })
      )
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(makeKey({ key: 'd', ctrlKey: true }), makeTarget(), makeState())
    ).toEqual({ type: 'duplicate-boxes' });

    // Clicking a color swatch leaves focus on a <button> (isActivationControl=true, isArrowControl=false):
    // Delete & Arrow nudges still work, while Space/Enter do not hijack focused buttons.
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'ArrowUp', shiftKey: true }),
        makeTarget({ isActivationControl: true }),
        makeState()
      )
    ).toEqual({ type: 'nudge', dx: 0, dy: -0.03 });
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'Delete' }),
        makeTarget({ isActivationControl: true }),
        makeState()
      )
    ).toEqual({ type: 'delete-boxes' });
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'ArrowUp' }),
        makeTarget({ isArrowControl: true }),
        makeState()
      )
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'Enter' }),
        makeTarget({ isActivationControl: true }),
        makeState({ toolMode: 'crop' })
      )
    ).toBeNull();
  });

  it('scopes Space hold-pan to canvas hover/focus in redact mode and enforces modal/export guards', () => {
    expect(
      resolveStudioShortcutAction(makeKey({ key: ' ', code: 'Space' }), makeTarget(), makeState())
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: ' ', code: 'Space' }),
        makeTarget({ isPointerOverCanvas: true }),
        makeState()
      )
    ).toEqual({ type: 'hold-pan-start' });

    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 's', ctrlKey: true }),
        makeTarget(),
        makeState({ hasBlockingModal: true })
      )
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 's', ctrlKey: true }),
        makeTarget(),
        makeState({ exporting: true })
      )
    ).toBeNull();
    expect(
      resolveStudioShortcutAction(makeKey({ key: 's', ctrlKey: true }), makeTarget(), makeState())
    ).toEqual({ type: 'export' });

    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'Escape' }),
        makeTarget(),
        makeState({ shortcutsHelpOpen: true })
      )
    ).toEqual({ type: 'close-help' });
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'Escape' }),
        makeTarget(),
        makeState({ hasBlockingModal: true })
      )
    ).toEqual({ type: 'dismiss-blocking-modal' });
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'Escape' }),
        makeTarget(),
        makeState({ eyedropperActive: true })
      )
    ).toEqual({ type: 'cancel-eyedropper' });
  });

  it('nudges watermark in preview mode and inspects element classifiers cleanly', () => {
    expect(
      resolveStudioShortcutAction(
        makeKey({ key: 'ArrowLeft' }),
        makeTarget(),
        makeState({ toolMode: 'preview', selectedCount: 0 })
      )
    ).toEqual({ type: 'nudge', dx: -0.01, dy: 0 });

    const mockBtn = {
      tagName: 'BUTTON',
      isContentEditable: false,
      getAttribute: () => null,
      closest: () => null,
    } as unknown as EventTarget;
    expect(isEditableTarget(mockBtn)).toBe(false);
    expect(isActivationControlTarget(mockBtn)).toBe(true);
    expect(isArrowControlTarget(mockBtn)).toBe(false);

    const mockSlider = {
      tagName: 'DIV',
      isContentEditable: false,
      getAttribute: (name: string) => (name === 'role' ? 'slider' : null),
      closest: () => null,
    } as unknown as EventTarget;
    expect(isArrowControlTarget(mockSlider)).toBe(true);
    expect(isActivationControlTarget(mockSlider)).toBe(true);
  });
});

describe('PII chip track placement and default watermark position', () => {
  it('staggers 2+ adjacent detections and falls back to hover-only on 3+ dense clusters', () => {
    const denseRow: Pick<ProjectedPiiSuggestion, 'id' | 'category' | 'label' | 'maskedPreview' | 'stageRect'>[] = [
      {
        id: 'p1',
        category: 'phone',
        label: 'Phone',
        maskedPreview: '•••• 9988',
        stageRect: { x: 0.2, y: 0.5, width: 0.14, height: 0.025 },
      },
      {
        id: 'p2',
        category: 'email',
        label: 'Email',
        maskedPreview: 'a***@x.com',
        stageRect: { x: 0.28, y: 0.5, width: 0.16, height: 0.025 },
      },
      {
        id: 'p3',
        category: 'national-id',
        label: 'National ID',
        maskedPreview: '9001•••',
        stageRect: { x: 0.3, y: 0.5, width: 0.1, height: 0.025 },
      },
      {
        id: 'p4',
        category: 'email',
        label: 'Email',
        maskedPreview: 'b***@y.com',
        stageRect: { x: 0.78, y: 0.72, width: 0.18, height: 0.025 },
      },
    ];

    const placements = computePiiChipPlacements(denseRow);
    expect(placements.p1).toEqual({
      verticalSide: 'top',
      horizontalAlign: 'left',
      compactHoverOnly: false,
    });
    expect(placements.p2).toEqual({
      verticalSide: 'bottom',
      horizontalAlign: 'left',
      compactHoverOnly: false,
    });
    expect(placements.p3.compactHoverOnly).toBe(true);
    expect(placements.p4.horizontalAlign).toBe('right');
  });

  it('resolves shared watermark default positions consistently across styles', () => {
    const stamp = buildLayerForStyle('stamp', '2026-12-19');
    expect(getDefaultWatermarkPos(stamp)).toEqual({ x: 0.68, y: 0.7 });

    const palang = buildLayerForStyle('palang', '2026-12-19');
    expect(getDefaultWatermarkPos(palang)).toEqual({ x: 0.32, y: 0.3 });

    const diagonal = buildLayerForStyle('diagonal', '2026-12-19');
    expect(getDefaultWatermarkPos(diagonal)).toEqual({ x: 0.5, y: 0.5 });

    expect(getDefaultWatermarkPos({ ...palang, posX: 0.42, posY: 0.81 })).toEqual({
      x: 0.42,
      y: 0.81,
    });
  });
});
