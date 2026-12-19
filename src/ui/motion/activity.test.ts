// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackActivity } from './activity';

describe('trackActivity', () => {
  let stop: () => void = () => {};
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const idle = () => document.documentElement.hasAttribute('data-idle');

  it('goes idle after 30 s without input and wakes up on the next one', () => {
    stop = trackActivity();
    expect(idle()).toBe(false);
    vi.advanceTimersByTime(20_000);
    window.dispatchEvent(new Event('pointermove'));
    vi.advanceTimersByTime(20_000);
    expect(idle()).toBe(false); // the input 20 s ago keeps it awake
    vi.advanceTimersByTime(10_001);
    expect(idle()).toBe(true);
    window.dispatchEvent(new Event('keydown'));
    expect(idle()).toBe(false);
  });

  it('is idle while the window is not focused', () => {
    stop = trackActivity();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    window.dispatchEvent(new Event('blur'));
    expect(idle()).toBe(true);
    vi.mocked(document.hasFocus).mockReturnValue(true);
    window.dispatchEvent(new Event('focus'));
    expect(idle()).toBe(false);
  });
});
