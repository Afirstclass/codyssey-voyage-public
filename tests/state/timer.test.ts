import { expect, test } from 'vitest';
import { addTime, newTimer, remainingMs, startTimer } from '../../src/state/timer';

test('진행 중 타이머에 시간 더하고 빼기 (D50): 도는 중이든 멈춤이든, 0 아래로는 안 감', () => {
  const run = startTimer(newTimer(30_000), 1000);
  expect(remainingMs(addTime(run, 10_000, 5000), 5000)).toBe(36_000);
  expect(remainingMs(addTime(run, -60_000, 5000), 5000)).toBe(0);
  const stop = newTimer(30_000);
  expect(addTime(stop, -10_000, 0).leftMs).toBe(20_000);
  expect(addTime(stop, 10_000, 0).durationMs).toBe(40_000);
});
