import { describe, expect, test } from 'vitest';
import { ledgerTotal, TOTAL_COINS } from '../../src/engine/ledger';
import { activeTeams, adjustTeam, confirmVoyage, disbandTeam, gameRules, payoutFor, previewVoyage, prizeOrder, stepPrizeReveal, rejoinTeam, resetProgress, setTeamCount } from '../../src/state/actions';
import { createInitialState } from '../../src/state/initial';
import { nextPhase, slotOf, voyageOf } from '../../src/state/phases';
import type { AppState } from '../../src/state/types';

const withScores = (s: AppState, v: keyof AppState['games'], scores: Record<number, number>): AppState => ({
  ...s,
  games: { ...s.games, [v]: { scores, confirmed: false } },
});

describe('phases', () => {
  test('이벤트 단계 → 슬롯 번호, 항해 단계 → 구간', () => {
    expect(slotOf('event1')).toBe(1);
    expect(slotOf('event8')).toBe(8);
    expect(slotOf('voyage1')).toBeNull();
    expect(voyageOf('voyage3')).toBe('voyage3');
    expect(voyageOf('event3')).toBe('voyage2');
    expect(voyageOf('event4')).toBe('voyage2');
    expect(voyageOf('maintenance')).toBeNull();
  });

  test('다음 단계, 마지막이면 그대로', () => {
    expect(nextPhase('setup')).toBe('boarding');
    expect(nextPhase('event8')).toBe('arrival');
    // 종료 뒤 마지막 장면은 다음 세션 홍보(QR)
    expect(nextPhase('end')).toBe('promo');
    expect(nextPhase('promo')).toBe('promo');
  });
});

describe('결과 확정', () => {
  test('10팀은 프리셋, 해체로 9팀이면 알고리즘 지급표', () => {
    const s = createInitialState(10);
    expect(payoutFor(s, 'voyage1')).toEqual([10, 8, 7, 6, 5, 4, 4, 3, 2, 1]);
    const nine = disbandTeam(s, 10, 1);
    expect(payoutFor(nine, 'voyage1')).toHaveLength(9);
  });

  test('설정에서 수정한 지급표가 있으면 그것을 쓴다', () => {
    const s = { ...createInitialState(10), payoutOverrides: { '10-50': [5, 5, 5, 5, 5, 5, 5, 5, 5, 5] } };
    expect(payoutFor(s, 'voyage1')).toEqual([5, 5, 5, 5, 5, 5, 5, 5, 5, 5]);
  });

  test('미리보기: 순위와 지급 금화, 입력 안 한 팀은 0점', () => {
    const s = withScores(createInitialState(10), 'voyage1', { 1: 8, 2: 8, 3: 5 });
    const p = previewVoyage(s, 'voyage1');
    expect(p.rows.slice(0, 3).map((r) => [r.teamId, r.rank, r.award])).toEqual([
      [1, 1, 9],
      [2, 1, 9],
      [3, 3, 7],
    ]);
    expect(p.rows).toHaveLength(10);
  });

  test('OX는 생존자 수 ÷ 팀 인원 비율로 순위', () => {
    let s = createInitialState(6);
    s = { ...s, teams: s.teams.map((t) => (t.id === 2 ? { ...t, members: 5 } : t.id === 1 ? { ...t, members: 10 } : t)) };
    s = withScores(s, 'voyage4', { 1: 4, 2: 3 }); // 팀1 = 0.4, 팀2 = 0.6
    const p = previewVoyage(s, 'voyage4');
    expect(p.rows[0].teamId).toBe(2);
  });

  test('확정: 금화 반영, 확정 표시, 타이브레이커 기록, 아테나 해제, 총량 유지', () => {
    let s = createInitialState(10);
    s = { ...s, events: { ...s.events, athenaTeamId: 3 } };
    s = withScores(s, 'voyage2', { 1: 5, 2: 4, 3: 3 });
    const r = confirmVoyage(s, 'voyage2');
    expect(r.state.games.voyage2.confirmed).toBe(true);
    expect(r.state.ledger.coins[1]).toBe(14);
    expect(r.delta[3]).toBe(10 + 2);
    expect(r.state.stats.charades).toEqual({ 1: 5, 2: 4, 3: 3 });
    expect(r.state.events.athenaTeamId).toBeNull();
    expect(ledgerTotal(r.state.ledger)).toBe(TOTAL_COINS);
  });

  test('OX 확정 시 생존자 수를 타이브레이커로 기록', () => {
    const s = withScores(createInitialState(10), 'voyage4', { 1: 7 });
    expect(confirmVoyage(s, 'voyage4').state.stats.oxSurvivors).toEqual({ 1: 7 });
  });
});

describe('팀 관리', () => {
  test('팀 수 변경: 이름은 유지하고 원장을 다시 만든다', () => {
    let s = createInitialState(10);
    s = { ...s, teams: s.teams.map((t) => (t.id === 1 ? { ...t, name: '오디세우스' } : t)) };
    const r = setTeamCount(s, 12);
    expect(r.teams).toHaveLength(12);
    expect(r.teams[0].name).toBe('오디세우스');
    expect(Object.keys(r.ledger.coins)).toHaveLength(12);
  });

  test('진행 중 늘리기 (D48): 해체한 팀부터 다시 참가, 모자라면 새 팀. 모두 0개, 기존 금화는 그대로', () => {
    let s = adjustTeam(createInitialState(10), 1, 5);
    s = disbandTeam(s, 4, 'reserve');
    const r = setTeamCount(s, 11);
    expect(activeTeams(r)).toHaveLength(11);
    expect(r.teams.find((t) => t.id === 4)!.active).toBe(true);
    expect(r.teams.find((t) => t.id === 11)).toMatchObject({ name: '11호선', active: true });
    expect(r.ledger.coins[11]).toBe(0);
    expect(r.ledger.coins[1]).toBe(5);
    expect(ledgerTotal(r.ledger)).toBe(TOTAL_COINS);
  });

  test('진행 중 줄이기는 해체로 팀을 골라야 한다 (D48)', () => {
    const s = adjustTeam(createInitialState(10), 1, 1);
    expect(() => setTeamCount(s, 8)).toThrow(/해체/);
  });

  test('팀 수는 2~14 (D48, D67)', () => {
    expect(setTeamCount(createInitialState(), 2).teams).toHaveLength(2);
    expect(() => setTeamCount(createInitialState(), 1)).toThrow();
    expect(setTeamCount(createInitialState(2), 14).teams).toHaveLength(14);
    expect(() => setTeamCount(createInitialState(), 15)).toThrow();
  });

  test('해체 금화를 예비금으로 (D48), 다시 참가는 0개', () => {
    const s = disbandTeam(adjustTeam(createInitialState(10), 4, 3), 4, 'reserve');
    expect(s.ledger.coins[4]).toBe(0);
    expect(s.ledger.reserve).toBe(20);
    const r = rejoinTeam(s, 4);
    expect(r.teams.find((t) => t.id === 4)!.active).toBe(true);
    expect(r.ledger.coins[4]).toBe(0);
  });

  test('지급표는 확정 시점의 참가 팀 수 기준: 3팀이면 3칸, 합 = 풀', () => {
    let s = setTeamCount(createInitialState(), 3);
    expect(payoutFor(s, 'voyage1')).toHaveLength(3);
    s = disbandTeam(setTeamCount(createInitialState(), 5), 5, 1);
    expect(payoutFor(s, 'voyage2').reduce((a, b) => a + b, 0)).toBe(70);
    expect(payoutFor(s, 'voyage2')).toHaveLength(4);
  });

  test('해체: 금화를 지정 팀에 합치고 비활성화', () => {
    const s = disbandTeam(adjustTeam(createInitialState(10), 4, 3), 4, 1);
    expect(s.teams.find((t) => t.id === 4)!.active).toBe(false);
    expect(s.ledger.coins[1]).toBe(3);
    expect(s.ledger.coins[4]).toBe(0);
  });
});

describe('지급표 수정 (C-03)', () => {
  test('합이 풀과 같으면 저장, 다르면 거부', async () => {
    const { setPayoutOverride } = await import('../../src/state/actions');
    const s = createInitialState(10);
    const t = [11, 8, 7, 6, 5, 4, 3, 3, 2, 1];
    expect(setPayoutOverride(s, 50, t).payoutOverrides['10-50']).toEqual(t);
    expect(payoutFor(setPayoutOverride(s, 50, t), 'voyage1')).toEqual(t);
    expect(() => setPayoutOverride(s, 50, [10, 8, 7, 6, 5, 4, 4, 3, 2, 2])).toThrow(/51/);
    expect(() => setPayoutOverride(s, 50, [50])).toThrow(/10개/);
    expect(() => setPayoutOverride(s, 50, [52, -2, 0, 0, 0, 0, 0, 0, 0, 0])).toThrow();
  });

  test('null이면 수정본을 지우고 기본 지급표로', async () => {
    const { setPayoutOverride } = await import('../../src/state/actions');
    const s = setPayoutOverride(createInitialState(10), 50, [11, 8, 7, 6, 5, 4, 3, 3, 2, 1]);
    expect(payoutFor(setPayoutOverride(s, 50, null), 'voyage1')).toEqual([10, 8, 7, 6, 5, 4, 4, 3, 2, 1]);
  });
});

describe('진행 초기화', () => {
  test('금화·결과·로그·단계는 지우고 팀 이름·인원·문제·설정·지급표·대본은 유지, 해체 팀은 복귀', () => {
    let s = createInitialState(10);
    s = { ...s, teams: s.teams.map((t) => (t.id === 1 ? { ...t, name: '오디세우스', members: 5 } : t)) };
    s = { ...s, questions: { ...s.questions, charades: [{ category: '탈것', word: '배' }] }, payoutOverrides: { '10-50': [10, 8, 7, 6, 5, 4, 4, 3, 2, 1] } };
    s = { ...s, settings: { ...s.settings, bgmVolume: 0.3 }, scripts: { setup: '고친 대본' }, phase: 'voyage2', startedAt: 1 };
    s = disbandTeam(confirmVoyage(withScores(s, 'voyage1', { 1: 3 }), 'voyage1').state, 4, 1);
    const r = resetProgress(s);
    expect(r.phase).toBe('setup');
    expect(r.startedAt).toBeNull();
    expect(r.log).toEqual([]);
    expect(r.games.voyage1.confirmed).toBe(false);
    expect(Object.values(r.ledger.coins).every((c) => c === 0)).toBe(true);
    expect(ledgerTotal(r.ledger)).toBe(TOTAL_COINS);
    expect(r.teams[0]).toMatchObject({ name: '오디세우스', members: 5 });
    expect(r.teams.every((t) => t.active)).toBe(true);
    expect(r.questions.charades).toEqual([{ category: '탈것', word: '배' }]);
    expect(r.payoutOverrides).toEqual(s.payoutOverrides);
    expect(r.settings).toEqual(s.settings);
    expect(r.scripts).toEqual({ setup: '고친 대본' });
  });
});

describe('게임 규칙 카드', () => {
  test('마지막 줄은 걸린 금화와 현재 팀 수 기준 1등 금화', () => {
    const s = createInitialState(10);
    expect(gameRules(s, 'voyage1').at(-1)).toBe('걸린 금화 50개 · 1등 10개');
    expect(gameRules(s, 'voyage2').at(-1)).toBe('걸린 금화 70개 · 1등 14개');
  });

  test('팀 수가 바뀌거나 지급표를 고치면 1등 금화도 따라 바뀐다', () => {
    const three = setTeamCount(createInitialState(), 3);
    expect(gameRules(three, 'voyage1').at(-1)).toBe(`걸린 금화 50개 · 1등 ${payoutFor(three, 'voyage1')[0]}개`);
    const edited = { ...createInitialState(10), payoutOverrides: { '10-50': [5, 5, 5, 5, 5, 5, 5, 5, 5, 5] } };
    expect(gameRules(edited, 'voyage4').at(-1)).toBe('걸린 금화 50개 · 1등 5개');
  });
});

describe('상품 공개 (D70)', () => {
  test('Space마다: 카드판 → 꼴찌 순위부터 한 묶음씩 → 모든 배 공통 → 끝(null)', () => {
    let s = createInitialState(3);
    s = { ...s, phase: 'arrival', ledger: { ...s.ledger, coins: { 1: 10, 2: 30, 3: 20 } } };
    const seen: (number | null)[] = [];
    let x: AppState | null = s;
    for (let k = 0; k < 6 && x; k++) {
      x = stepPrizeReveal(x, 1000 + k);
      seen.push(x?.live.prizeReveal?.shown ?? null);
    }
    // 0: 카드판만, 1~3: 3위·2위·1위, 4: 공통 상품, 그다음은 끝
    expect(seen).toEqual([0, 1, 2, 3, 4, null]);
    expect(prizeOrder(s).map((g) => g.teamIds)).toEqual([[1], [3], [2]]);
  });
});
