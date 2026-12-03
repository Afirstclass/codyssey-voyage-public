import { expect, test } from 'vitest';
import { shipProgress } from '../../src/screen/screen';

test('정박 전에는 최대 90%, 정박 후에는 모든 배가 이타카(100%)', () => {
  expect(shipProgress(60, 'voyage4', 10)).toBe(0.9);
  expect(shipProgress(30, 'voyage4', 10)).toBe(0.5);
  expect(shipProgress(3, 'arrival', 10)).toBe(1);
  expect(shipProgress(0, 'end', 10)).toBe(1);
});

test('항로 길이는 팀 수에 맞춘다 (D49): 평균 금화의 2.5배가 끝', () => {
  // 4팀이면 평균 60개 → 150개가 끝. 60개는 40%
  expect(shipProgress(60, 'voyage2', 4)).toBeCloseTo(0.4);
  expect(shipProgress(-3, 'voyage2', 4)).toBe(0);
});

test('입항 순서: 금화가 많은 팀부터', async () => {
  const { dockGroups } = await import('../../src/screen/screen');
  const { createInitialState } = await import('../../src/state/initial');
  const s = createInitialState(6);
  const coins = { ...s.ledger.coins, 1: 3, 2: 9, 3: 5 };
  expect(dockGroups({ ...s, ledger: { ...s.ledger, coins } }).flat().slice(0, 3)).toEqual([2, 3, 1]);
});

test('입항 묶음: 최종 순위가 같은 배는 함께 들어온다 (D64)', async () => {
  const { dockGroups } = await import('../../src/screen/screen');
  const { createInitialState } = await import('../../src/state/initial');
  const s = createInitialState(4);
  // 1·2번 팀 금화·OX·몸으로 모두 같음 → 공동 1위, 3번 3위, 4번 4위
  const coins = { 1: 9, 2: 9, 3: 5, 4: 1 };
  expect(dockGroups({ ...s, ledger: { ...s.ledger, coins } })).toEqual([[1, 2], [3], [4]]);
});

test('금화가 같아도 OX 생존자로 순위가 갈리면 따로 들어온다', async () => {
  const { dockGroups } = await import('../../src/screen/screen');
  const { createInitialState } = await import('../../src/state/initial');
  const s = createInitialState(2);
  const t = { ...s, ledger: { ...s.ledger, coins: { 1: 9, 2: 9 } }, stats: { ...s.stats, oxSurvivors: { 1: 2, 2: 5 } } };
  expect(dockGroups(t)).toEqual([[2], [1]]);
});
