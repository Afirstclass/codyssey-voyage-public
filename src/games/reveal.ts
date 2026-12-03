// 결과 발표 (D55): 확정 뒤 진행자가 Space를 누를 때마다 꼴찌 순위부터 한 묶음(동점은 함께)씩 금화 탑을 공개한다.
// 시간표는 여기 한 곳에서 계산해 스크린 애니메이션과 진행자 창 효과음이 같은 박자로 움직이게 한다 (순수 함수)
import type { VoyageId } from '../engine/ledger';
import type { TeamId } from '../engine/payout';

export interface RevealTeam {
  teamId: TeamId;
  /** 게임 지급 금화 */
  award: number;
  /** 아테나의 가호로 실제 받은 금화 (예비금이 모자라면 2보다 적다) */
  athena: number;
}

export interface RevealGroup {
  rank: number;
  teams: RevealTeam[];
}

export interface Reveal {
  voyage: VoyageId;
  /** 꼴찌 순위부터 */
  groups: RevealGroup[];
  /** 공개한 묶음 수 */
  shown: number;
  /**
   * 스크린에 발표를 띄웠는지 (D64). 확정하면 false로 준비만 하고, 진행자가 순위를 확인한 뒤 Space로 시작한다.
   * 예전 저장본엔 없다 (없으면 이미 시작한 것으로 본다)
   */
  started?: boolean;
  /** 동점 나머지로 예비금에 들어간 금화 */
  toReserve: number;
}

/** 확정 미리보기 행들을 순위별로 묶어 꼴찌부터 정렬 */
export function revealGroups(rows: { teamId: TeamId; rank: number; award: number }[], athena: { teamId: TeamId; bonus: number } | null): RevealGroup[] {
  const ranks = [...new Set(rows.map((r) => r.rank))].sort((a, b) => b - a);
  return ranks.map((rank) => ({
    rank,
    teams: rows
      .filter((r) => r.rank === rank)
      .map((r) => ({ teamId: r.teamId, award: r.award, athena: athena?.teamId === r.teamId ? athena.bonus : 0 })),
  }));
}

/** 1~3위는 보물고에서 금화가 포물선으로 날아가고, 그 아래는 덮개를 걷으면 탑이 솟아오른다 */
export const revealMode = (g: RevealGroup): 'arc' | 'rise' => (g.rank <= 3 ? 'arc' : 'rise');

/** 포물선으로 날리는 금화 수 상한 (2팀이면 1위가 46개라 다 날리면 너무 길다) */
export const MAX_FLIGHTS = 12;
/** 1위 직전 덮개가 떨리는 시간과 그 뒤 멈춤 */
export const DRUMROLL_MS = 1280;
export const DRUM_PAUSE_MS = 250;
/** 덮개 걷기, 탑 솟기, 금화 한 개 비행, 금화 사이 간격, 아테나 앞 멈춤 */
export const UNVEIL_MS = 450;
export const RISE_MS = 900;
export const FLIGHT_MS = 720;
export const COIN_GAP_MS = 140;
export const ATHENA_GAP_MS = 500;
/** 마지막 착지 뒤 여유 */
const TAIL_MS = 300;

export interface TeamSchedule {
  teamId: TeamId;
  /** 게임 금화 착지 시각들 (솟아오르기는 탑이 다 솟은 순간 한 번) */
  landings: number[];
  /** 아테나 금화 착지 시각들 */
  athenaLandings: number[];
}

export interface GroupSchedule {
  /** 덮개를 걷기 시작하는 시각 (Space 기준 ms) */
  unveilAt: number;
  teams: TeamSchedule[];
  endAt: number;
}

/** 한 묶음의 시간표. last = 1위 묶음 (북소리 뒤 공개) */
export function groupSchedule(g: RevealGroup, last: boolean): GroupSchedule {
  const unveilAt = last ? DRUMROLL_MS + DRUM_PAUSE_MS : 0;
  const start = unveilAt + UNVEIL_MS;
  const arc = revealMode(g) === 'arc';
  const teams = g.teams.map((t) => {
    const landings =
      t.award === 0 ? [] : arc ? Array.from({ length: Math.min(t.award, MAX_FLIGHTS) }, (_, k) => start + k * COIN_GAP_MS + FLIGHT_MS) : [start + RISE_MS];
    const athenaStart = (landings.at(-1) ?? start) + ATHENA_GAP_MS;
    const athenaLandings = Array.from({ length: t.athena }, (_, k) => athenaStart + k * COIN_GAP_MS + FLIGHT_MS);
    return { teamId: t.teamId, landings, athenaLandings };
  });
  const endAt = Math.max(start, ...teams.flatMap((t) => [...t.landings, ...t.athenaLandings])) + TAIL_MS;
  return { unveilAt, teams, endAt };
}
