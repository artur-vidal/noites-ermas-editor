import { describe, expect, it } from 'vitest';
import { isValidUsername, normalizeUsername, usernameToEmail } from './username';

describe('username helpers', () => {
  it('normalizes case and whitespace', () => {
    expect(normalizeUsername('  Ana ')).toBe('ana');
  });

  it('maps a username to the synthetic e-mail', () => {
    expect(usernameToEmail(' Ana')).toBe('ana@noites-ermas.local');
  });

  it.each(['ana', 'bruno_2', 'joao.silva', 'a-b'])('accepts %s', (u) => {
    expect(isValidUsername(u)).toBe(true);
  });

  it.each(['ab', 'Ana', '_ana', 'ana_', 'ana silva', 'ana@x', 'a'.repeat(33)])(
    'rejects %s',
    (u) => {
      expect(isValidUsername(u)).toBe(false);
    },
  );
});
