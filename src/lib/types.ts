export type WatermarkStyle = 'palang' | 'tiled' | 'diagonal' | 'stamp';

export type RedactionMode =
  | 'solid-black'
  | 'solid-white'
  | 'pixelate'
  | 'auto-bg'
  | 'pattern'
  | 'mask-stars';

export type RedactionShape = 'rect' | 'rounded' | 'oval';

export type BlurVariant = 'mosaic' | 'smooth' | 'bars';

export type PatternVariant = 'hatch' | 'grid' | 'noise';

export type MaskChar = '*' | 'X' | '•';

export type ExportFormat = 'pdf' | 'jpg' | 'png' | 'zip';

export type RotationDeg = 0 | 90 | 180 | 270;

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PagePrep {
  rotation: RotationDeg;
  crop: NormalizedRect | null;
}

export type WatermarkAnchor = 'tl' | 'tr' | 'bl' | 'br' | 'center';

export type WatermarkWeight = 'normal' | 'bold' | 'heavy';

export interface WatermarkLayer {
  id: string;
  name: string;
  enabled: boolean;
  style: WatermarkStyle;
  text: string;
  recipient: string;
  dateText: string;
  includeDate: boolean;
  fontSize: number; // 10 - 64 scale relative to 1000px reference diagonal
  color: string;
  opacity: number; // 0.05 - 0.90
  angle: number; // -90 to +90 deg
  spacing: number; // 1.1 - 3.5 multiplier for tiled grid
  lineWidth: number; // 1 - 12 px at 1000px reference
  bandGap: number; // 24 - 160 px gap between parallel rails at 1000px reference
  palangSpan: 'corner' | 'full';
  cornerAnchor?: WatermarkAnchor;
  posX?: number; // optional normalized 0..1 custom position
  posY?: number; // optional normalized 0..1 custom position
  fontWeight?: WatermarkWeight;
  showRails?: boolean;
  pageScope?: 'all' | 'selected';
  pageIds?: string[];
  pageRange?: string;
}

export interface RedactionBox extends NormalizedRect {
  id: string;
  mode: RedactionMode;
  color?: string;
  blurBlockSize?: number; // 8 - 36 px scale relative to 1000px longest edge
  blurVariant?: BlurVariant;
  patternVariant?: PatternVariant;
  maskChar?: MaskChar;
  shape?: RedactionShape;
  borderWidth?: number; // 0 - 8 thickness relative to 1000px reference edge
  borderColor?: string;
  label?: string;
}

export interface DocumentPage {
  id: string;
  sourceFileId?: string;
  sourceName: string;
  sourceType: 'image' | 'pdf';
  sourceBlob: Blob;
  pdfPageNumber?: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  prep: PagePrep;
  redactions: RedactionBox[];
  applyWatermark: boolean;
}

export interface CompressionTarget {
  maxBytes: number | null; // null = original quality
  label: string;
}

export type ExportMode = 'combined' | 'per-document';

export interface ExportOptions {
  format: ExportFormat;
  imageMime: 'image/jpeg' | 'image/png';
  targetBytes: number | null;
  baseFilename: string;
  maxExportEdge?: number;
  password?: string;
  pdfPasswords?: ReadonlyMap<Blob, string>;
  exportMode?: ExportMode;
}

export interface RenderBounds {
  width: number;
  height: number;
}

/**
 * Minimal Canvas 2D drawing surface abstraction (DIP) so pure renderers work
 * across DOM canvas, OffscreenCanvas, and Node Vitest mocks.
 */
export interface Canvas2DLike {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angleRad: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  closePath?(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  fill?(): void;
  stroke(): void;
  ellipse?(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number
  ): void;
  roundRect?(x: number, y: number, w: number, h: number, radii?: number | number[]): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  clip?(): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(text: string): { width: number };
  drawImage(image: unknown, ...args: number[]): void;
  getImageData?(sx: number, sy: number, sw: number, sh: number): ImageData;
  putImageData?(imageData: ImageData, dx: number, dy: number): void;
  globalAlpha: number;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: CanvasLineCap;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  imageSmoothingEnabled: boolean;
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): Canvas2DLike | null;
  toBlob?(callback: BlobCallback, type?: string, quality?: number): void;
  convertToBlob?(options?: { type?: string; quality?: number }): Promise<Blob>;
}

export interface CanvasFactory {
  create(width: number, height: number): CanvasLike;
}

export interface WatermarkLayerRenderer {
  readonly style: WatermarkStyle;
  draw(ctx: Canvas2DLike, bounds: RenderBounds, layer: WatermarkLayer): void;
}

export interface RedactionRenderer {
  readonly mode: RedactionMode;
  draw(
    ctx: Canvas2DLike,
    sourceCanvas: CanvasLike,
    box: Partial<RedactionBox> & NormalizedRect,
    bounds: RenderBounds
  ): void;
}

export interface EncodedPage {
  filename: string;
  bytes: Uint8Array;
  mime: 'image/jpeg' | 'image/png';
  width: number;
  height: number;
}

export interface ExportVerificationCheck {
  label: string;
  passed: boolean;
}

export interface ExportVerificationReport {
  passed: boolean;
  checkedFileCount: number;
  selectableChars: number;
  annotations: number;
  metadataTags: number;
  exifGpsFound: boolean;
  passwordVerified?: boolean;
  summaryText: string;
  failureReason?: string;
  checks: ExportVerificationCheck[];
}

export interface PerFileExportSummary {
  filename: string;
  bytes: number;
  overBudget: boolean;
  verificationPassed: boolean;
  failureReason?: string;
}

export interface ExportArtifact {
  filename: string;
  blob: Blob;
  mime: string;
  totalBytes: number;
  targetBytes?: number | null;
  overBudget?: boolean;
  lowResolutionWarning: boolean;
  usedMaxEdge: number;
  extraFiles?: Array<{ filename: string; blob: Blob }>;
  perFileSummaries?: PerFileExportSummary[];
  verification?: ExportVerificationReport;
}

export interface DocumentExporter {
  readonly format: ExportFormat;
  package(pages: EncodedPage[], baseFilename: string, password?: string): Promise<ExportArtifact>;
}
