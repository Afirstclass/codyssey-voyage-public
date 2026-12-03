// 쉬는 시간 뒤 선원 교류 미션 (D66): 자기소개 선착순, 서로 다른 팀만 인정, 성공한 팀은 예비금에서 금화
import { describe, expect, test } from 'vitest';
import { ledgerTotal, TOTAL_COINS } from '../../src/engine/ledger';
import { startMission, toggleMissionTeam } from '../../src/state/actions';
import { createInitialState } from '../../src/state/initial';

const ready = () => {
  const s = createInitialState(5);
  s.phase = 'maintenance';
  return startMission(s, 1_000);
};

describe('선원 교류 미션', () => {
  test('시작하면 미션 화면과 함께 미션 타이머(기본 2분)가 바로 돈다', () => {
    const s = ready();
    expect(s.live.mission).toEqual({ teams: [] });
    expect(s.live.eventTimer).toEqual({ durationMs: 120_000, endsAt: 121_000, leftMs: 120_000 });
  });

  test('나온 선원의 팀은 예비금에서 1개를 받고, 다시 누르면 취소되어 돌려준다', () => {
    let s = ready();
    const reserve = s.ledger.reserve;
    const r = toggleMissionTeam(s, 2);
    s = r.state;
    expect(r.delta).toEqual({ 2: 1 });
    expect(s.ledger.coins[2]).toBe(1);
    expect(s.ledger.reserve).toBe(reserve - 1);
    expect(ledgerTotal(s.ledger)).toBe(TOTAL_COINS);
    const back = toggleMissionTeam(s, 2);
    expect(back.delta).toEqual({ 2: -1 });
    expect(back.state.ledger.coins[2]).toBe(0);
    expect(back.state.ledger.reserve).toBe(reserve);
    expect(back.state.live.mission!.teams).toEqual([]);
  });

  test('서로 다른 팀 3팀까지만 (설정 인원)', () => {
    let s = ready();
    for (const id of [1, 2, 3]) s = toggleMissionTeam(s, id).state;
    expect(() => toggleMissionTeam(s, 4)).toThrow('3팀');
    expect(s.live.mission!.teams.map((t) => t.id)).toEqual([1, 2, 3]);
  });

  test('보상은 설정값, 예비금이 모자라면 남은 만큼만, 없으면 받지 못한다', () => {
    let s = ready();
    s = { ...s, settings: { ...s.settings, mission: { ...s.settings.mission, reward: 2 } }, ledger: { ...s.ledger, reserve: 3, pools: { ...s.ledger.pools, voyage1: s.ledger.pools.voyage1 + s.ledger.reserve - 3 } } };
    s = toggleMissionTeam(s, 1).state;
    const r = toggleMissionTeam(s, 2);
    expect(r.delta).toEqual({ 2: 1 });
    expect(r.state.live.mission!.teams).toEqual([{ id: 1, amount: 2 }, { id: 2, amount: 1 }]);
    expect(() => toggleMissionTeam(r.state, 3)).toThrow('예비금');
    expect(ledgerTotal(r.state.ledger)).toBe(TOTAL_COINS);
  });
});
