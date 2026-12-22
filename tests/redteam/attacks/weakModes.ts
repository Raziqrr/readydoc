import { createCanvas } from '@napi-rs/canvas';
import { REDACTION_RENDERERS } from '../../../src/lib/redact/registry';
import type { BlurVariant, CanvasLike, RedactionBox, RedactionMode } from '../../../src/lib/types';
import { EXPORT_EDGE } from '../support/env';

/**
 * Worst-case reversal test of Pixelate/Blur/solid fills. The attacker knows the font, size, exact
 * position, the digit alphabet and the layout (###-##-####), and searches by guess-and-compare against
 * the app's real renderer. Chance level is 10% per digit.
 */
const LABEL = 'SSN ';
const DIGIT_COUNT = 9;
const LEFT_MARGIN_PX = 100;
const BASELINE_EM = 1.65;
const BOX_PAD_EM = 0.12;
const BOX_HEIGHT_EM = 1.3;
const BOX_TOP_EM = 1.0;
const CANVAS_HEIGHT_EM = 2.4;
const SEARCH_RESTARTS = 2;
const SEARCH_PASSES = 2;
const RNG_MULTIPLIER = 1664525;
const RNG_INCREMENT = 1013904223;

export interface RecoveryResult {
  exactPct: number;
  digitPct: number;
}

export interface RecoveryConfig {
  mode: RedactionMode;
  variant?: BlurVariant;
  /** Block-size slider value as the app stores it (UI range 8-36). */
  slider?: number;
  /** Text size in pixels on the 3200 px export edge (about 46 = body text, 84 = headings). */
  fontPx: number;
  trials: number;
  seed: number;
}

const format = (d: number[]) => `${d.slice(0, 3).join('')}-${d.slice(3, 5).join('')}-${d.slice(5).join('')}`;

export function recoverSecretDigits(config: RecoveryConfig): RecoveryResult {
  let seed = config.seed;
  const random = () => {
    seed = (seed * RNG_MULTIPLIER + RNG_INCREMENT) >>> 0;
    return seed / 2 ** 32;
  };
  const randomDigits = () => Array.from({ length: DIGIT_COUNT }, () => Math.floor(random() * 10));

  const height = Math.round(config.fontPx * CANVAS_HEIGHT_EM);
  const canvas = createCanvas(EXPORT_EDGE, height);
  const ctx = canvas.getContext('2d');
  ctx.font = `${config.fontPx}px Arial`;
  const labelWidth = ctx.measureText(LABEL).width;
  const secretWidth = ctx.measureText('000-00-0000').width;
  const baseline = Math.round(config.fontPx * BASELINE_EM);
  const pad = Math.round(config.fontPx * BOX_PAD_EM);
  const rect = {
    x: Math.floor(LEFT_MARGIN_PX + labelWidth - pad),
    y: Math.floor(baseline - config.fontPx * BOX_TOP_EM),
    width: Math.ceil(secretWidth + pad * 2),
    height: Math.ceil(config.fontPx * BOX_HEIGHT_EM),
  };
  const box: RedactionBox = {
    id: 'attack',
    x: rect.x / EXPORT_EDGE,
    y: rect.y / height,
    width: rect.width / EXPORT_EDGE,
    height: rect.height / height,
    mode: config.mode,
    ...(config.slider !== undefined ? { blurBlockSize: config.slider } : {}),
    ...(config.variant ? { blurVariant: config.variant } : {}),
  };

  const observe = (digits: number[]): Float32Array => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, EXPORT_EDGE, height);
    ctx.fillStyle = '#000';
    ctx.font = `${config.fontPx}px Arial`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(LABEL + format(digits), LEFT_MARGIN_PX, baseline);
    REDACTION_RENDERERS[config.mode].draw(ctx as never, canvas as unknown as CanvasLike, box, { width: EXPORT_EDGE, height });
    const data = ctx.getImageData(rect.x, rect.y, rect.width, rect.height).data;
    const gray = new Float32Array(rect.width * rect.height);
    for (let i = 0, j = 0; i < data.length; i += 4, j += 1) gray[j] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    return gray;
  };

  const distance = (candidate: Float32Array, target: Float32Array) => {
    let sum = 0;
    for (let i = 0; i < candidate.length; i += 1) sum += (candidate[i] - target[i]) ** 2;
    return sum;
  };

  const attack = (target: Float32Array): number[] => {
    let best: { digits: number[]; score: number } | null = null;
    for (let restart = 0; restart < SEARCH_RESTARTS; restart += 1) {
      const current = randomDigits();
      let currentScore = distance(observe(current), target);
      for (let pass = 0; pass < SEARCH_PASSES; pass += 1) {
        let changed = false;
        for (let position = 0; position < DIGIT_COUNT; position += 1) {
          const original = current[position];
          let bestDigit = original;
          let bestScore = currentScore;
          for (let digit = 0; digit < 10; digit += 1) {
            if (digit === original) continue;
            current[position] = digit;
            const score = distance(observe(current), target);
            if (score < bestScore) {
              bestScore = score;
              bestDigit = digit;
            }
          }
          current[position] = bestDigit;
          if (bestDigit !== original) {
            changed = true;
            currentScore = bestScore;
          }
        }
        if (!changed) break;
      }
      if (!best || currentScore < best.score) best = { digits: [...current], score: currentScore };
    }
    return (best as { digits: number[] }).digits;
  };

  let exact = 0;
  let digitHits = 0;
  for (let trial = 0; trial < config.trials; trial += 1) {
    const truth = randomDigits();
    const guess = attack(observe(truth));
    const hits = guess.filter((digit, index) => digit === truth[index]).length;
    digitHits += hits;
    if (hits === DIGIT_COUNT) exact += 1;
  }
  return {
    exactPct: Math.round((exact / config.trials) * 100),
    digitPct: Math.round((digitHits / (config.trials * DIGIT_COUNT)) * 100),
  };
}
