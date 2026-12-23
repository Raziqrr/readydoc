export type OgCardVariant = 'watermark' | 'redact' | 'compress' | 'check' | 'guide';

export interface OgCardInput {
  badge: string;
  title: string;
  subtitle: string;
  chips: string[];
  variant: OgCardVariant;
}

export function renderOgCardPng(input: OgCardInput): Buffer;
