export type StudioStageMode = 'preview' | 'redact' | 'crop' | 'inspect';
export type StudioRedactPointerTool = 'draw' | 'select' | 'pan';

export interface ShortcutKeyInput {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  repeat: boolean;
  isComposing?: boolean;
}

export interface ShortcutTargetContext {
  isEditable: boolean;
  isActivationControl: boolean;
  isArrowControl: boolean;
  insideStudioOrBody: boolean;
  hasTextSelection: boolean;
  isCanvasFocused: boolean;
  isPointerOverCanvas: boolean;
}

export interface StudioShortcutState {
  hasPages: boolean;
  toolMode: StudioStageMode;
  selectedCount: number;
  pageRedactionCount: number;
  eyedropperActive: boolean;
  shortcutsHelpOpen: boolean;
  hasBlockingModal: boolean;
  exporting: boolean;
  ingesting: boolean;
  pageCount: number;
}

export type StudioShortcutAction =
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'export' }
  | { type: 'select-all-boxes' }
  | { type: 'duplicate-boxes' }
  | { type: 'delete-boxes' }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'switch-mode'; mode: 'preview' | 'redact' | 'crop' }
  | { type: 'set-redact-tool'; tool: StudioRedactPointerTool }
  | { type: 'toggle-eyedropper' }
  | { type: 'cancel-eyedropper' }
  | { type: 'apply-crop' }
  | { type: 'cancel-crop' }
  | { type: 'clear-selection' }
  | { type: 'rotate'; delta: 90 | -90 }
  | { type: 'zoom'; op: 'in' | 'out' | 'reset' }
  | { type: 'step-page'; dir: -1 | 1 }
  | { type: 'hold-pan-start' }
  | { type: 'open-help' }
  | { type: 'close-help' }
  | { type: 'dismiss-blocking-modal' };

export interface ShortcutDisplayEntry {
  keys: string;
  label: string;
}

export interface ShortcutDisplayGroup {
  title: string;
  items: ShortcutDisplayEntry[];
}

export const STUDIO_SHORTCUT_GROUPS: ShortcutDisplayGroup[] = [
  {
    title: 'Modes',
    items: [
      { keys: 'W', label: 'Watermark mode' },
      { keys: 'H', label: 'Hide / Redact mode' },
      { keys: 'C', label: 'Crop page (Enter apply, Esc cancel)' },
    ],
  },
  {
    title: 'Hide Tools',
    items: [
      { keys: 'V', label: 'Select & multi-select boxes' },
      { keys: 'B', label: 'Draw cover box' },
      { keys: 'P / Hold Space', label: 'Pan / scroll canvas' },
      { keys: 'I', label: 'Eyedropper color picker' },
    ],
  },
  {
    title: 'Selection & Nudging',
    items: [
      { keys: 'Arrows / Shift+Arrows', label: 'Nudge boxes or watermark (1% / 3%)' },
      { keys: 'Ctrl/Cmd + D', label: 'Duplicate selected box(es)' },
      { keys: 'Ctrl/Cmd + A', label: 'Select all boxes on page' },
      { keys: 'Delete / Backspace', label: 'Delete selected box(es)' },
      { keys: 'Ctrl/Cmd + Z / Y', label: 'Undo / Redo' },
    ],
  },
  {
    title: 'Page, View & Export',
    items: [
      { keys: '[ / ]', label: 'Previous / Next page' },
      { keys: 'Q / E', label: 'Rotate left / right 90°' },
      { keys: '+ / - / 0', label: 'Zoom in / out / reset 100%' },
      { keys: 'Ctrl/Cmd + S', label: 'Download export' },
      { keys: 'Esc / ?', label: 'Dismiss selection or toggle shortcuts' },
    ],
  },
];

function isElement(node: EventTarget | null): node is HTMLElement {
  return Boolean(node && typeof node === 'object' && 'tagName' in node);
}

/**
 * Returns true if the event target accepts typed input or native value selection.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

/**
 * Returns true if the focused control natively consumes Space or Enter activation.
 */
export function isActivationControlTarget(target: EventTarget | null): boolean {
  if (isEditableTarget(target)) return true;
  if (!isElement(target)) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
  const role = target.getAttribute('role');
  return role === 'button' || role === 'tab' || role === 'slider' || role === 'menuitem' || role === 'link';
}

/**
 * Returns true when the focused control natively uses Arrow keys (sliders, ARIA tabs, menus).
 * Regular <button> controls (swatches, Fill mode pills) intentionally return false so Arrows nudge boxes smoothly.
 */
export function isArrowControlTarget(target: EventTarget | null): boolean {
  if (isEditableTarget(target)) return true;
  if (!isElement(target)) return false;
  const role = target.getAttribute('role');
  return role === 'slider' || role === 'tab' || role === 'menuitem' || role === 'listbox' || role === 'radiogroup';
}

/**
 * Classifies a DOM keyboard event into a deterministic Studio action (or null when browser defaults apply).
 */
export function resolveStudioShortcutAction(
  ev: ShortcutKeyInput,
  target: ShortcutTargetContext,
  state: StudioShortcutState
): StudioShortcutAction | null {
  if (!state.hasPages || ev.isComposing) return null;

  const keyLower = ev.key.toLowerCase();
  const hasPrimaryMod = (ev.ctrlKey || ev.metaKey) && !ev.altKey;

  if (state.shortcutsHelpOpen) {
    if (ev.key === 'Escape' && !ev.repeat) return { type: 'close-help' };
    if (ev.key === '?' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.repeat && !target.isEditable) {
      return { type: 'close-help' };
    }
    return null;
  }

  if (state.hasBlockingModal) {
    if (ev.key === 'Escape' && !ev.repeat) return { type: 'dismiss-blocking-modal' };
    return null;
  }

  if (hasPrimaryMod) {
    if (target.isEditable) return null;
    if (keyLower === 'z' && !ev.shiftKey) return { type: 'undo' };
    if (keyLower === 'y' || (keyLower === 'z' && ev.shiftKey)) return { type: 'redo' };
    if (keyLower === 's' && !ev.shiftKey) {
      if (ev.repeat || state.exporting || state.ingesting) return null;
      return { type: 'export' };
    }
    if (keyLower === 'a' && !ev.shiftKey) {
      if (
        ev.repeat ||
        !target.insideStudioOrBody ||
        target.hasTextSelection ||
        state.toolMode !== 'redact' ||
        state.pageRedactionCount === 0
      ) {
        return null;
      }
      return { type: 'select-all-boxes' };
    }
    if (keyLower === 'd' && !ev.shiftKey) {
      if (
        ev.repeat ||
        !target.insideStudioOrBody ||
        state.toolMode !== 'redact' ||
        state.selectedCount === 0
      ) {
        return null;
      }
      return { type: 'duplicate-boxes' };
    }
    return null;
  }

  if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  if (target.isEditable || !target.insideStudioOrBody) return null;

  if (ev.key === 'Escape' && !ev.repeat) {
    if (state.eyedropperActive) return { type: 'cancel-eyedropper' };
    if (state.toolMode === 'crop') return { type: 'cancel-crop' };
    if (state.toolMode === 'redact' && state.selectedCount > 0) return { type: 'clear-selection' };
    return null;
  }

  if (ev.key === 'Enter' && !ev.repeat && !target.isActivationControl && state.toolMode === 'crop') {
    return { type: 'apply-crop' };
  }

  if (ev.key === ' ' || ev.code === 'Space') {
    if (
      state.toolMode === 'redact' &&
      !target.isActivationControl &&
      (target.isCanvasFocused || target.isPointerOverCanvas)
    ) {
      return { type: 'hold-pan-start' };
    }
    return null;
  }

  if (ev.key === '?' && !ev.repeat) {
    return { type: 'open-help' };
  }

  if (
    ev.key === 'ArrowLeft' ||
    ev.key === 'ArrowRight' ||
    ev.key === 'ArrowUp' ||
    ev.key === 'ArrowDown'
  ) {
    if (target.isArrowControl || target.hasTextSelection) return null;
    if (state.toolMode !== 'redact' && state.toolMode !== 'preview') return null;
    if (state.toolMode === 'redact' && state.selectedCount === 0) return null;
    const step = ev.shiftKey ? 0.03 : 0.01;
    if (ev.key === 'ArrowLeft') return { type: 'nudge', dx: -step, dy: 0 };
    if (ev.key === 'ArrowRight') return { type: 'nudge', dx: step, dy: 0 };
    if (ev.key === 'ArrowUp') return { type: 'nudge', dx: 0, dy: -step };
    return { type: 'nudge', dx: 0, dy: step };
  }

  if (ev.key === '+' || ev.key === '=') {
    return { type: 'zoom', op: 'in' };
  }
  if (ev.key === '-' || ev.key === '_') {
    return { type: 'zoom', op: 'out' };
  }
  if (ev.key === '0' && !ev.repeat) {
    return { type: 'zoom', op: 'reset' };
  }

  if (ev.repeat) return null;

  if (ev.key === 'Delete' || ev.key === 'Backspace') {
    if (state.toolMode === 'redact' && state.selectedCount > 0) {
      return { type: 'delete-boxes' };
    }
    return null;
  }

  if (keyLower === 'w') return { type: 'switch-mode', mode: 'preview' };
  if (keyLower === 'h') return { type: 'switch-mode', mode: 'redact' };
  if (keyLower === 'c') return { type: 'switch-mode', mode: 'crop' };

  if (keyLower === 'q') return { type: 'rotate', delta: -90 };
  if (keyLower === 'e') return { type: 'rotate', delta: 90 };

  if (ev.key === '[' && state.pageCount > 1) return { type: 'step-page', dir: -1 };
  if (ev.key === ']' && state.pageCount > 1) return { type: 'step-page', dir: 1 };

  if (state.toolMode === 'redact') {
    if (keyLower === 'v') return { type: 'set-redact-tool', tool: 'select' };
    if (keyLower === 'b') return { type: 'set-redact-tool', tool: 'draw' };
    if (keyLower === 'p') return { type: 'set-redact-tool', tool: 'pan' };
    if (keyLower === 'i') return { type: 'toggle-eyedropper' };
  }

  return null;
}
