import { expect, test } from 'vitest';
import { finalRanking } from '../../src/engine/final';

test('금화 순, 동점이면 OX 생존자 수, 그다음 몸으로 말해요 맞힌 수', () => {
  const r = finalRanking([
    { id: 1, coins: 30, oxSurvivors: 2, charades: 5 },
    { id: 2, coins: 30, oxSurvivors: 4, charades: 1 },
    { id: 3, coins: 30, oxSurvivors: 4, charades: 3 },
    { id: 4, coins: 40, oxSurvivors: 0, charades: 0 },
  ]);
  expect(r.map((t) => t.id)).toEqual([4, 3, 2, 1]);
  expect(r.map((t) => t.rank)).toEqual([1, 2, 3, 4]);
});

test('세 기준 모두 같으면 공동 순위', () => {
  const r = finalRanking([
    { id: 1, coins: 10, oxSurvivors: 1, charades: 1 },
    { id: 2, coins: 10, oxSurvivors: 1, charades: 1 },
    { id: 3, coins: 5, oxSurvivors: 1, charades: 1 },
  ]);
  expect(r.map((t) => t.rank)).toEqual([1, 1, 3]);
});
