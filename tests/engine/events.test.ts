import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { applyEvent, EVENT_IDS, isAllowedInSlot, pickEvent, pickOtherTeam, pickTeam, type EventId } from '../../src/engine/events';
import { adjustCoins, ledgerTotal, newLedger, TOTAL_COINS } from '../../src/engine/ledger';

/** 테스트용 결정적 난수 (mulberry32) */
function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('슬롯 제약', () => {
  test('칼립소의 거래는 7번 슬롯(항해4 시작) 고정 (D37)', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter((s) => isAllowedInSlot('calypso', s))).toEqual([7]);
  });

  test('해적의 습격은 5·6번 슬롯만 (D37)', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter((s) => isAllowedInSlot('pirates', s))).toEqual([5, 6]);
  });

  test('아테나의 가호는 시작 슬롯(1·3·5·7)만', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter((s) => isAllowedInSlot('athena', s))).toEqual([1, 3, 5, 7]);
  });

  test('헤르메스의 장난(선원 맞바꾸기)·포세이돈의 분노는 5번 슬롯(항해3) 이후만 (D62)', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter((s) => isAllowedInSlot('crewSwap', s))).toEqual([5, 6, 7, 8]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter((s) => isAllowedInSlot('poseidon', s))).toEqual([5, 6, 7, 8]);
  });
});

describe('pickEvent', () => {
  test('8슬롯 연속 추첨: 8종 각 1회, 제약 준수 (속성 테스트)', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const rng = seeded(seed);
        const used: EventId[] = [];
        for (let slot = 1; slot <= 8; slot++) {
          const e = pickEvent(slot, used, rng);
          if (e === null || used.includes(e) || !isAllowedInSlot(e, slot)) return false;
          used.push(e);
        }
        return new Set(used).size === 8;
      }),
    );
  });

  test('남은 이벤트로 남은 슬롯을 못 채우는 선택은 피한다', () => {
    // 슬롯 6: 남은 건 해적·포세이돈·칼립소. 해적은 5·6뿐이고 7은 칼립소라, 6에는 해적이 들어가야 한다
    const used: EventId[] = ['fairWind', 'treasure', 'athena', 'fog', 'crewSwap'];
    for (let s = 0; s < 50; s++) expect(pickEvent(6, used, seeded(s))).toBe('pirates');
  });

  test('칼립소는 7번에서 반드시 나온다', () => {
    for (let s = 0; s < 50; s++) {
      const rng = seeded(s);
      const used: EventId[] = [];
      for (let slot = 1; slot <= 8; slot++) used.push(pickEvent(slot, used, rng)!);
      expect(used[6]).toBe('calypso');
      expect(used.indexOf('pirates') + 1).toBeGreaterThanOrEqual(5);
    }
  });

  test('넣을 수 있는 이벤트가 없으면 null', () => {
    const used = EVENT_IDS.filter((e) => e !== 'calypso');
    expect(pickEvent(8, used, seeded(1))).toBeNull();
  });
});

describe('팀 추첨', () => {
  test('직전 대상 팀은 제외', () => {
    for (let s = 0; s < 100; s++) expect(pickTeam([1, 2, 3], 2, seeded(s))).not.toBe(2);
  });

  test('후보가 1팀뿐이면 그 팀', () => {
    expect(pickTeam([4], 4, seeded(1))).toBe(4);
  });

  test('상대 팀은 자기 자신 제외', () => {
    for (let s = 0; s < 100; s++) expect(pickOtherTeam([1, 2, 3], 1, seeded(s))).not.toBe(1);
  });
});

describe('applyEvent', () => {
  // 팀1=5, 팀2=1, 팀3·4=0, 예비금 14
  const base = () => adjustCoins(adjustCoins(newLedger(ids(4)), 1, 5), 2, 1);

  test('순풍 +3 (예비금에서)', () => {
    const r = applyEvent(base(), 'fairWind', { teamId: 3 });
    expect(r.ledger.coins[3]).toBe(3);
    expect(r.ledger.reserve).toBe(11);
    expect(r.delta).toEqual({ 3: 3 });
  });

  test('순풍은 예비금 한도까지만', () => {
    const l = { ...base(), reserve: 2 };
    expect(applyEvent(l, 'fairWind', { teamId: 3 }).ledger.coins[3]).toBe(2);
  });

  test('포세이돈의 분노 −2 (예비금으로 회수, 마이너스 허용 D41)', () => {
    expect(applyEvent(base(), 'poseidon', { teamId: 1 }).ledger.coins[1]).toBe(3);
    const r = applyEvent(base(), 'poseidon', { teamId: 2 });
    expect(r.ledger.coins[2]).toBe(-1);
    expect(r.ledger.reserve).toBe(16);
  });

  test('해적의 습격: 상대 팀에서 2개 (상대가 마이너스가 되어도 2개, D41)', () => {
    const r = applyEvent(base(), 'pirates', { teamId: 3, otherId: 1 });
    expect(r.ledger.coins[3]).toBe(2);
    expect(r.ledger.coins[1]).toBe(3);
    const p = applyEvent(base(), 'pirates', { teamId: 3, otherId: 2 });
    expect(p.ledger.coins[3]).toBe(2);
    expect(p.ledger.coins[2]).toBe(-1);
  });

  test('보물섬 미션: 성공 +4, 실패 변동 없음', () => {
    expect(applyEvent(base(), 'treasure', { teamId: 3, success: true }).ledger.coins[3]).toBe(4);
    expect(applyEvent(base(), 'treasure', { teamId: 3, success: false }).delta).toEqual({});
  });

  test('칼립소의 거래: 금화 전체 맞교환', () => {
    const r = applyEvent(base(), 'calypso', { teamId: 1, otherId: 2 });
    expect(r.ledger.coins[1]).toBe(1);
    expect(r.ledger.coins[2]).toBe(5);
    expect(r.delta).toEqual({ 1: -4, 2: 4 });
  });

  test('아테나의 가호: 이벤트 때 바로 +2, 예비금 한도까지', () => {
    expect(applyEvent(base(), 'athena', { teamId: 3 }).delta).toEqual({ 3: 2 });
    const poor = { ...base(), reserve: 1, coins: { ...base().coins, 4: base().coins[4] + base().reserve - 1 } };
    expect(applyEvent(poor, 'athena', { teamId: 3 }).delta).toEqual({ 3: 1 });
  });

  test('선원 교환·짙은 안개는 즉시 금화 변동 없음', () => {
    for (const e of ['crewSwap', 'fog'] as const) {
      expect(applyEvent(base(), e, { teamId: 1, otherId: 2 }).delta).toEqual({});
    }
  });

  test('모든 이벤트 후 총량 240 유지 (속성 테스트)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...EVENT_IDS), fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 4 }), fc.boolean(), (e, a, b, ok) => {
        const r = applyEvent(base(), e, { teamId: a, otherId: a === b ? (a % 4) + 1 : b, success: ok });
        return ledgerTotal(r.ledger) === TOTAL_COINS && r.ledger.reserve >= 0;
      }),
    );
  });
});
