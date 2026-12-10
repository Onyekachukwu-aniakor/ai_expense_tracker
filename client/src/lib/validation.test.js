import { describe, expect, it } from 'vitest';
import { email, newPassword, passwordScore } from './validation';

describe('validation', () => {
  it('normalises and checks email', () => {
    expect(email.parse('  Ada@Example.COM ')).toBe('ada@example.com');
    expect(email.safeParse('nope').success).toBe(false);
  });
  it('requires 8+ character passwords', () => {
    expect(newPassword.safeParse('short').success).toBe(false);
    expect(newPassword.safeParse('long-enough').success).toBe(true);
  });
  it('scores password strength', () => {
    expect(passwordScore('')).toBe(0);
    expect(passwordScore('abc')).toBe(0);
    expect(passwordScore('Ab1!')).toBe(1); // capped at 1 while under 8 characters
    expect(passwordScore('Sup3r-Secret!x')).toBe(4);
  });
});
