import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { adjustCoins, confirmGame, ledgerTotal, mergeTeam, newLedger, TOTAL_COINS } from '../../src/engine/ledger';
import { payoutTable } from '../../src/engine/payout';

const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('ledger', () => {
  test('새 원장: 팀 0개, 예비금 20, 게임 풀 50/70/50/50, 총량 240', () => {
    const l = newLedger(ids(10));
    expect(l.reserve).toBe(20);
    expect(l.pools).toEqual({ voyage1: 50, voyage2: 70, voyage3: 50, voyage4: 50 });
    expect(Object.values(l.coins).every((c) => c === 0)).toBe(true);
    expect(ledgerTotal(l)).toBe(TOTAL_COINS);
  });

  test('결과 확정: 지급 후 풀은 0, 총량 유지', () => {
    const l = newLedger(ids(10));
    const scores = Object.fromEntries(ids(10).map((id) => [id, 10 - id]));
    const r = confirmGame(l, 'voyage1', scores, payoutTable(10, 50), null);
    expect(r.ledger.pools.voyage1).toBe(0);
    expect(r.ledger.coins[1]).toBe(10);
    expect(r.delta[10]).toBe(1);
    expect(ledgerTotal(r.ledger)).toBe(TOTAL_COINS);
  });

  test('동점 나머지는 예비금으로 들어간다', () => {
    const l = newLedger(ids(10));
    const scores = Object.fromEntries(ids(10).map((id) => [id, id <= 3 ? 8 : 10 - id]));
    const r = confirmGame(l, 'voyage1', scores, payoutTable(10, 50), null);
    expect(r.ledger.reserve).toBe(21);
    expect(ledgerTotal(r.ledger)).toBe(TOTAL_COINS);
  });

  test('아테나의 가호: 결과 확정 시 대상 팀 +2 (예비금에서)', () => {
    const l = newLedger(ids(10));
    const scores = Object.fromEntries(ids(10).map((id) => [id, 10 - id]));
    const r = confirmGame(l, 'voyage1', scores, payoutTable(10, 50), 5);
    expect(r.ledger.coins[5]).toBe(5 + 2);
    expect(r.ledger.reserve).toBe(18);
    expect(r.delta[5]).toBe(7);
  });

  test('아테나의 가호는 예비금 한도까지만', () => {
    const l = { ...newLedger(ids(10)), reserve: 1 };
    const scores = Object.fromEntries(ids(10).map((id) => [id, 10 - id]));
    const r = confirmGame(l, 'voyage1', scores, payoutTable(10, 50), 5);
    expect(r.ledger.coins[5]).toBe(5 + 1);
    expect(r.ledger.reserve).toBe(0);
  });

  test('이미 확정된 구간은 다시 확정할 수 없다', () => {
    const l = newLedger(ids(10));
    const scores = Object.fromEntries(ids(10).map((id) => [id, 10 - id]));
    const once = confirmGame(l, 'voyage1', scores, payoutTable(10, 50), null).ledger;
    expect(() => confirmGame(once, 'voyage1', scores, payoutTable(10, 50), null)).toThrow();
  });

  test('지급표 합이 풀과 다르면 거부', () => {
    const l = newLedger(ids(10));
    expect(() => confirmGame(l, 'voyage1', { 1: 1 }, [49], null)).toThrow();
  });

  test('직접 수정: + 는 예비금 한도까지, − 는 예비금으로 (팀은 마이너스 허용 D41)', () => {
    let l = newLedger(ids(3));
    l = adjustCoins(l, 1, 5);
    expect(l.coins[1]).toBe(5);
    expect(l.reserve).toBe(15);
    l = adjustCoins(l, 1, -9);
    expect(l.coins[1]).toBe(-4);
    expect(l.reserve).toBe(24);
    l = adjustCoins(l, 1, 4);
    expect(l.reserve).toBe(20);
    l = adjustCoins(l, 2, 99);
    expect(l.coins[2]).toBe(20);
    expect(l.reserve).toBe(0);
    expect(ledgerTotal(l)).toBe(TOTAL_COINS);
  });

  test('팀 병합: 해체 팀 금화를 지정 팀에 합산', () => {
    let l = adjustCoins(adjustCoins(newLedger(ids(3)), 1, 4), 2, 3);
    l = mergeTeam(l, 1, 2);
    expect(l.coins[1]).toBe(0);
    expect(l.coins[2]).toBe(7);
    expect(ledgerTotal(l)).toBe(TOTAL_COINS);
  });

  test('6~14팀 4구간 임의 점수 확정 후 팀 합 + 예비금 = 240 (속성 테스트)', () => {
    const voyages = ['voyage1', 'voyage2', 'voyage3', 'voyage4'] as const;
    fc.assert(
      fc.property(
        fc.integer({ min: 6, max: 14 }),
        fc.array(fc.integer({ min: 0, max: 8 }), { minLength: 56, maxLength: 56 }),
        fc.option(fc.integer({ min: 1, max: 6 }), { nil: null }),
        (n, raw, athena) => {
          let l = newLedger(ids(n));
          voyages.forEach((v, k) => {
            const scores = Object.fromEntries(ids(n).map((id) => [id, raw[k * 14 + id - 1]]));
            l = confirmGame(l, v, scores, payoutTable(n, l.pools[v]), athena).ledger;
          });
          const teamSum = Object.values(l.coins).reduce((a, b) => a + b, 0);
          return teamSum + l.reserve === TOTAL_COINS && l.reserve >= 0;
        },
      ),
    );
  });
});
