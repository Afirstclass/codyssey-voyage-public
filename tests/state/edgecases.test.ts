// 지난 검토에서 재현한 예외 상황 (예비금 마이너스, 해체 팀, 실제 지급액)
import { expect, test } from 'vitest';
import { adjustCoins, ledgerTotal, TOTAL_COINS } from '../../src/engine/ledger';
import { applyEvent } from '../../src/engine/events';
import { adjustTeam, confirmVoyage, disbandTeam, drawTeam, manualEvent, resolveTreasure, rollEvent } from '../../src/state/actions';
import { charadesDone } from '../../src/games/logic';
import { createInitialState } from '../../src/state/initial';
import type { AppState } from '../../src/state/types';

const minus30 = (): AppState => {
  const s = createInitialState(10);
  return { ...s, ledger: { ...s.ledger, coins: { ...s.ledger.coins, 10: -30, 1: 30 } } };
};

test('마이너스 팀은 예비금으로 해체할 수 없다', () => {
  expect(() => disbandTeam(minus30(), 10, 'reserve')).toThrow(/다른 팀/);
});

test('마이너스 팀은 다른 팀에 합칠 수 있고 총량 240 유지', () => {
  const s = disbandTeam(minus30(), 10, 1);
  expect(s.ledger.coins[1]).toBe(0);
  expect(ledgerTotal(s.ledger)).toBe(TOTAL_COINS);
});

test('예비금이 마이너스여도 가산이 금화를 빼앗지 않는다', () => {
  const s = createInitialState(10);
  const l = { ...s.ledger, reserve: -5, coins: { ...s.ledger.coins, 1: 25 } };
  expect(adjustCoins(l, 1, 3).coins[1]).toBe(25);
  expect(applyEvent(l, 'fairWind', { teamId: 1 }).ledger.coins[1]).toBe(25);
});

test('추첨된 팀이 해체되면 추첨을 취소하고 다시 뽑는다', () => {
  let s = drawTeam(createInitialState(10), 1, () => 0.99); // 10호선
  expect(s.events.pending?.teamId).toBe(10);
  s = disbandTeam(s, 10, 1);
  expect(s.events.pending).toBeNull();
  const r = rollEvent(s, 1, () => 0.99);
  expect(r.state.events.slots[0].teamId).not.toBe(10);
});

test('아테나 대상 팀이 해체되면 +2를 취소한다', () => {
  let s = manualEvent(createInitialState(10), 1, 'athena', 10, null).state;
  s = disbandTeam(s, 10, 1);
  expect(s.events.athenaTeamId).toBeNull();
  const scores = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 9 - i]));
  const r = confirmVoyage({ ...s, games: { ...s.games, voyage1: { scores, confirmed: false } } }, 'voyage1');
  expect(r.state.ledger.coins[10]).toBe(0);
  expect(ledgerTotal(r.state.ledger)).toBe(TOTAL_COINS);
});

test('몸으로 말해요 끝 판단은 참가 중인 팀만 센다', () => {
  let s = createInitialState(3);
  s = { ...s, games: { ...s.games, voyage2: { scores: { 1: 2, 3: 1 }, confirmed: false } } };
  s = disbandTeam(s, 3, 1);
  expect(charadesDone(s)).toBe(false); // 2호선이 아직 안 했다
  s = { ...s, games: { ...s.games, voyage2: { scores: { ...s.games.voyage2.scores, 2: 0 }, confirmed: false } } };
  expect(charadesDone(s)).toBe(true);
});

test('슬롯에 실제로 받은 금화를 기록한다 (예비금 부족)', () => {
  let s = createInitialState(10);
  s = adjustTeam(s, 2, 19); // 예비금 1
  const wind = manualEvent(s, 1, 'fairWind', 1, null).state;
  expect(wind.events.slots[0].amount).toBe(1);
  const t = resolveTreasure(manualEvent(wind, 2, 'treasure', 3, null).state, 2, true).state;
  expect(t.events.slots.find((x) => x.slot === 2)!.amount).toBe(0);
});
