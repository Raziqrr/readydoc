import { describe, expect, it } from 'vitest';
import { formatOfflinePillLabel } from '../src/lib/offlineState';

describe('formatOfflinePillLabel (#33)', () => {
  it('shows Offline guarantee when offline and SW-controlled', () => {
    expect(formatOfflinePillLabel({ online: false, swControlled: true })).toEqual({
      label: 'Offline: nothing can leave this device',
      tone: 'offline-ready',
    });
  });

  it('never falsely claims Works offline when SW is not controlling the page', () => {
    expect(formatOfflinePillLabel({ online: true, swControlled: false })).toEqual({
      label: 'Local RAM',
      tone: 'ram-only',
    });
  });

  it('shows Works offline when online and SW-controlled', () => {
    expect(formatOfflinePillLabel({ online: true, swControlled: true })).toEqual({
      label: 'Works offline',
      tone: 'online-ready',
    });
  });
});
