import { describe, expect, it } from 'vitest';

import { phoneHref } from './phone';

describe('phoneHref', () => {
  it('dials the canonical number however it was typed', () => {
    expect(phoneHref('+77009990004')).toBe('tel:+77009990004');
    expect(phoneHref('8 (700) 999-00-04')).toBe('tel:+77009990004');
  });

  it('keeps other dialable numbers and refuses placeholders', () => {
    expect(phoneHref('+7 7172 12 34 56')).toBe('tel:+77172123456');
    expect(phoneHref('+49 30 123456')).toBe('tel:+4930123456');
    expect(phoneHref('')).toBeNull();
    expect(phoneHref('superadmin:1')).toBeNull();
  });
});
