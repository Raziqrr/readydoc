/**
 * Single source of truth for the synthetic, non-PII specimen identity card
 * rendered in both IntakeSpecimenPreview (landing page) and createSampleMockIdPage
 * (Studio canvas sample).
 */
export const SPECIMEN_ID = {
  shortHeader: 'SPECIMEN ID',
  fullHeader: 'SPECIMEN IDENTITY CARD',
  badge: 'NON-PII SAMPLE',
  cardNumber: 'RD-8492-0194',
  holderName: 'HANNAH TAN',
  validThru: '14 AUG 2031',
  stampDate: '18 DEC 2026',
  address: '42 SAMPLE AVENUE · DISTRICT 04',
  mrz: 'IDMYS880412145921<<<<<TAN<<HANNAH<<<<<',
  portraitUrl: '/specimen-portrait.jpg',
  sampleFilename: 'sample-mock-id.png',
} as const;
