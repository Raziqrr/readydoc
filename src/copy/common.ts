import { plural } from './plural';

/** Wording that more than one part of the tool shows. A word belongs here once a second file needs it. */
export const COMMON_COPY = {
  styles: {
    palang: 'Cross-line',
    tiled: 'Tiled grid',
    diagonal: 'Diagonal banner',
    stamp: 'Corner seal',
  },
  colors: {
    black: 'Black',
    white: 'White',
    slate: 'Slate',
    navy: 'Navy',
  },
  download: (format: string) => `Download ${format}`,
  nav: {
    watermark: 'Watermark',
    export: 'Export',
    crop: 'Crop',
    hide: 'Hide',
  },
  cropSizeHint: 'Approximate preview-scale size (excludes watermarks, redactions, and export compression)',
  actions: {
    applyCrop: 'Apply crop',
    cancel: 'Cancel',
    showLayer: 'Show layer',
    downloadAnyway: 'Download anyway',
    dismiss: 'Dismiss',
  },
  hideSuggestion: (label: string, preview: string) => `Hide ${label} ${preview}`,
  cover: {
    erase: 'Erase',
    blur: 'Blur',
    blockBlur: 'Block Blur',
  },
  boxColor: (name: string) => `Box colour ${name}`,
  password: {
    hide: 'Hide password',
    show: 'Show password',
  },
  sizes: {
    original: 'Original',
    under500kb: 'Under 500 KB',
    under1mb: 'Under 1 MB',
    under2mb: 'Under 2 MB',
    under5mb: 'Under 5 MB',
  },
  linkCopied: 'Link copied',
  files: (count: number) => plural(count, 'file', 'files'),
  downloadTitle: 'Download exported file (Ctrl+S)',
  mutedOnPage: (page: number) => `Watermarks muted on page ${page}.`,
  layerHidden: 'Selected watermark layer is hidden.',
  emptyWatermark: 'This watermark is empty. Add text to show it.',
} as const;
