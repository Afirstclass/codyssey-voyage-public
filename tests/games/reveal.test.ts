// 결과 발표 (D55): 꼴찌부터 한 묶음씩 공개, 동점은 함께, 아테나 +2는 따로
import { expect, test } from 'vitest';
import { groupSchedule, MAX_FLIGHTS, revealGroups, revealMode } from '../../src/games/reveal';
import { advanceReveal, finishPayout, startReveal } from '../../src/state/actions';
import { createInitialState } from '../../src/state/initial';
import { ledgerTotal, TOTAL_COINS } from '../../src/engine/ledger';
import type { AppState } from '../../src/state/types';

const rows = [
  { teamId: 3, rank: 1, award: 10 },
  { teamId: 1, rank: 2, award: 8 },
  { teamId: 2, rank: 2, award: 8 },
  { teamId: 4, rank: 4, award: 0 },
];

test('꼴찌 순위부터, 동점은 한 묶음', () => {
  const g = revealGroups(rows, null);
  expect(g.map((x) => x.rank)).toEqual([4, 2, 1]);
  expect(g[1].teams.map((t) => t.teamId)).toEqual([1, 2]);
  expect(g[0].teams[0]).toEqual({ teamId: 4, award: 0, athena: 0 });
});

test('아테나 보너스는 그 팀에 따로 붙는다', () => {
  const g = revealGroups(rows, { teamId: 2, bonus: 2 });
  expect(g[1].teams.find((t) => t.teamId === 2)!.athena).toBe(2);
  expect(g[1].teams.find((t) => t.teamId === 1)!.athena).toBe(0);
});

test('1~3위는 포물선 금화, 그 아래는 솟아오르기', () => {
  expect(revealMode({ rank: 3, teams: [] })).toBe('arc');
  expect(revealMode({ rank: 4, teams: [] })).toBe('rise');
});

test('포물선 금화는 최대 12개만 날리고, 아테나 금화는 게임 금화 뒤에', () => {
  const s = groupSchedule({ rank: 1, teams: [{ teamId: 1, award: 46, athena: 2 }] }, false);
  const t = s.teams[0];
  expect(t.landings).toHaveLength(MAX_FLIGHTS);
  expect(t.athenaLandings).toHaveLength(2);
  expect(Math.min(...t.athenaLandings)).toBeGreaterThan(Math.max(...t.landings));
  expect(s.endAt).toBeGreaterThan(Math.max(...t.athenaLandings));
});

test('마지막(1위) 묶음은 북소리만큼 늦게 공개된다', () => {
  const g = { rank: 1, teams: [{ teamId: 1, award: 10, athena: 0 }] };
  expect(groupSchedule(g, true).unveilAt).toBeGreaterThan(groupSchedule(g, false).unveilAt);
});

test('금화 0개 팀은 착지 소리가 없다', () => {
  const s = groupSchedule({ rank: 9, teams: [{ teamId: 1, award: 0, athena: 0 }] }, false);
  expect(s.teams[0].landings).toEqual([]);
});

const scored = (): AppState => {
  const s = createInitialState(4);
  return { ...s, phase: 'voyage1', games: { ...s.games, voyage1: { scores: { 1: 5, 2: 5, 3: 8, 4: 1 }, confirmed: false } } };
};

test('확정하면 발표를 준비만 한다: 스크린에는 아직 안 뜸 (금화는 확정 때 이미 움직임, D64)', () => {
  const r = startReveal(scored(), 'voyage1');
  expect(r.state.games.voyage1.confirmed).toBe(true);
  expect(ledgerTotal(r.state.ledger)).toBe(TOTAL_COINS);
  const rv = r.state.live.reveal!;
  expect(rv.voyage).toBe('voyage1');
  expect(rv.started).toBe(false);
  expect(rv.shown).toBe(0);
  expect(rv.groups.map((g) => g.rank)).toEqual([4, 2, 1]);
  const sum = rv.groups.flatMap((g) => g.teams).reduce((a, t) => a + t.award, 0);
  expect(sum + rv.toReserve).toBe(50);
});

test('아테나 보너스는 예비금이 모자라면 실제로 받은 만큼만', () => {
  // 동점이 없어야 나머지가 예비금에 들어오지 않는다
  let s = scored();
  s = { ...s, games: { ...s.games, voyage1: { scores: { 1: 5, 2: 4, 3: 8, 4: 1 }, confirmed: false } } };
  s = { ...s, ledger: { ...s.ledger, reserve: 1, coins: { ...s.ledger.coins, 1: 19 } }, events: { ...s.events, athenaTeamId: 4 } };
  const team4 = startReveal(s, 'voyage1').state.live.reveal!.groups[0].teams[0];
  expect(team4.athena).toBe(1);
});

test('첫 Space는 발표 시작, 그다음 Space마다 한 묶음씩, 다 보여 준 뒤에는 발표를 닫고 배 전진은 대기', () => {
  let s = startReveal(scored(), 'voyage1').state;
  s = advanceReveal(s);
  expect(s.live.reveal!.started).toBe(true);
  expect(s.live.reveal!.shown).toBe(0);
  s = advanceReveal(s);
  s = advanceReveal(s);
  s = advanceReveal(s);
  expect(s.live.reveal!.shown).toBe(3);
  s = advanceReveal(s);
  expect(s.live.reveal).toBeNull();
  expect(s.live.payoutPending).toBe('voyage1');
  expect(advanceReveal(s)).toBe(s);
  s = finishPayout(s);
  expect(s.live.payoutPending).toBeNull();
});

test('예전 저장본의 발표(started 없음)는 이미 시작한 것으로 본다', () => {
  let s = startReveal(scored(), 'voyage1').state;
  const { started: _, ...old } = s.live.reveal!;
  s = { ...s, live: { ...s.live, reveal: old } };
  expect(advanceReveal(s).live.reveal!.shown).toBe(1);
});
