import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { distribute, payoutTable } from '../../src/engine/payout';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('payoutTable', () => {
  test('10팀 풀50은 합의된 프리셋', () => {
    expect(payoutTable(10, 50)).toEqual([10, 8, 7, 6, 5, 4, 4, 3, 2, 1]);
  });

  test('10팀 풀70은 합의된 프리셋', () => {
    expect(payoutTable(10, 70)).toEqual([14, 11, 10, 8, 7, 6, 5, 4, 3, 2]);
  });

  test('6팀 풀50은 가중치 알고리즘 결과', () => {
    // w = 6..1, Σw = 21 → 14.28, 11.90, 9.52, 7.14, 4.76, 2.38
    // 버림 14,11,9,7,4,2 = 47, 나머지 3개는 소수점 큰 순(.90, .76, .52)
    expect(payoutTable(6, 50)).toEqual([14, 12, 10, 7, 5, 2]);
  });

  test('꼴찌가 0이면 1등에서 1개를 옮긴다', () => {
    // 12팀 풀 10: Σw=78, 꼴찌 10/78 = 0.12 → 버림 0
    const t = payoutTable(12, 10);
    expect(t[11]).toBe(1);
    expect(sum(t)).toBe(10);
  });

  test('6~14팀, 풀 50/70 모두 합계 = 풀, 내림차순, 꼴찌 ≥ 1', () => {
    for (let n = 6; n <= 14; n++) {
      for (const p of [50, 70]) {
        const t = payoutTable(n, p);
        expect(t).toHaveLength(n);
        expect(sum(t)).toBe(p);
        expect(t[n - 1]).toBeGreaterThanOrEqual(1);
        for (let i = 1; i < n; i++) expect(t[i]).toBeLessThanOrEqual(t[i - 1]);
      }
    }
  });
});

describe('distribute', () => {
  const table = [10, 8, 7, 6, 5, 4, 4, 3, 2, 1];

  test('동점 없으면 점수 순으로 지급표 그대로', () => {
    const scores = { 1: 8, 2: 7, 3: 6, 4: 5, 5: 4, 6: 3, 7: 2, 8: 1, 9: 0.5, 10: 0 };
    const r = distribute(scores, table);
    expect(r.awards).toEqual({ 1: 10, 2: 8, 3: 7, 4: 6, 5: 5, 6: 4, 7: 4, 8: 3, 9: 2, 10: 1 });
    expect(r.toReserve).toBe(0);
  });

  test('2팀 공동 1등: 1·2등 금화 합 18을 9씩', () => {
    const scores = { 1: 8, 2: 8, 3: 6, 4: 5, 5: 4, 6: 3, 7: 2, 8: 1, 9: 0.5, 10: 0 };
    const r = distribute(scores, table);
    expect(r.awards[1]).toBe(9);
    expect(r.awards[2]).toBe(9);
    expect(r.awards[3]).toBe(7);
    expect(r.toReserve).toBe(0);
  });

  test('3팀 공동 2등: 8+7+6=21을 7씩, 다음 팀은 5등 금화', () => {
    const scores = { 1: 9, 2: 8, 3: 8, 4: 8, 5: 4, 6: 3, 7: 2, 8: 1, 9: 0.5, 10: 0 };
    const r = distribute(scores, table);
    expect([r.awards[2], r.awards[3], r.awards[4]]).toEqual([7, 7, 7]);
    expect(r.awards[5]).toBe(5);
    expect(r.toReserve).toBe(0);
  });

  test('나누어떨어지지 않으면 나머지는 예비금으로', () => {
    // 3팀 공동 1등 → 10+8+7=25 → 8씩, 나머지 1은 예비금
    const scores = { 1: 8, 2: 8, 3: 8, 4: 5, 5: 4, 6: 3, 7: 2, 8: 1, 9: 0.5, 10: 0 };
    const r = distribute(scores, table);
    expect([r.awards[1], r.awards[2], r.awards[3]]).toEqual([8, 8, 8]);
    expect(r.toReserve).toBe(1);
  });

  test('전원 동점이면 풀을 균등 분배하고 나머지는 예비금', () => {
    const scores = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, 3]));
    const r = distribute(scores, table);
    for (let i = 1; i <= 10; i++) expect(r.awards[i]).toBe(5);
    expect(r.toReserve).toBe(0);
  });

  test('생존 비율처럼 부동소수 점수도 같은 값이면 동점', () => {
    const scores = { 1: 3 / 10, 2: 6 / 20, 3: 0.1 };
    const r = distribute(scores, [5, 3, 2]);
    expect(r.awards).toEqual({ 1: 4, 2: 4, 3: 2 });
  });

  test('임의의 점수에서 지급 합 + 예비금 = 풀 (속성 테스트)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 6, max: 14 }), fc.constantFrom(50, 70), fc.array(fc.integer({ min: 0, max: 8 }), { minLength: 14, maxLength: 14 }), (n, p, raw) => {
        const scores = Object.fromEntries(raw.slice(0, n).map((s, i) => [i + 1, s]));
        const r = distribute(scores, payoutTable(n, p));
        return sum(Object.values(r.awards)) + r.toReserve === p && Object.values(r.awards).every((a) => a >= 0);
      }),
    );
  });
});
