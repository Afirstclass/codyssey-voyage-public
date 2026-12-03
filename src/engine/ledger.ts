// 금화 원장: 팀 보유 금화 + 예비금 + 아직 지급 안 된 게임 풀 = 240 (순수 함수)
import { distribute, type Scores, type TeamId } from './payout';

export const TOTAL_COINS = 240;
export const INITIAL_RESERVE = 20;
export const VOYAGES = ['voyage1', 'voyage2', 'voyage3', 'voyage4'] as const;
export type VoyageId = (typeof VOYAGES)[number];
export const GAME_POOLS: Record<VoyageId, number> = { voyage1: 50, voyage2: 70, voyage3: 50, voyage4: 50 };

export interface Ledger {
  /** 팀 ID → 보유 금화 (해체 팀도 0으로 남는다) */
  coins: Record<TeamId, number>;
  /** 예비금: 이벤트 가산 재원, 감점·동점 나머지 회수처 */
  reserve: number;
  /** 아직 지급되지 않은 게임 풀. 결과 확정 시 0이 된다 */
  pools: Record<VoyageId, number>;
}

/** 팀 ID 기준으로 금화 변동량을 기록 (0은 기록하지 않음) */
export type Delta = Record<TeamId, number>;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function newLedger(teamIds: TeamId[]): Ledger {
  return {
    coins: Object.fromEntries(teamIds.map((id) => [id, 0])),
    reserve: INITIAL_RESERVE,
    pools: { ...GAME_POOLS },
  };
}

/** 모든 상태 변경 후 이 값이 240이어야 한다 */
export function ledgerTotal(l: Ledger): number {
  return sum(Object.values(l.coins)) + l.reserve + sum(Object.values(l.pools));
}

/**
 * 게임 결과 확정: 지급표대로 풀을 팀에 나누고, 동점 나머지는 예비금으로.
 * 아테나의 가호 대상 팀은 예비금에서 +2 (예비금 한도까지).
 */
export function confirmGame(
  l: Ledger,
  voyage: VoyageId,
  scores: Scores,
  table: number[],
  athenaTeamId: TeamId | null,
): { ledger: Ledger; delta: Delta; toReserve: number; athenaBonus: number } {
  if (l.pools[voyage] === 0) throw new Error(`${voyage}는 이미 확정되었습니다`);
  if (sum(table) !== l.pools[voyage]) throw new Error(`지급표 합(${sum(table)})이 풀(${l.pools[voyage]})과 다릅니다`);

  const { awards, toReserve } = distribute(scores, table);
  const coins = { ...l.coins };
  const delta: Delta = {};
  for (const [id, a] of Object.entries(awards)) {
    coins[Number(id)] += a;
    delta[Number(id)] = a;
  }

  let reserve = l.reserve + toReserve;
  let athenaBonus = 0;
  if (athenaTeamId !== null && athenaTeamId in coins) {
    athenaBonus = Math.max(0, Math.min(2, reserve));
    coins[athenaTeamId] += athenaBonus;
    delta[athenaTeamId] = (delta[athenaTeamId] ?? 0) + athenaBonus;
    reserve -= athenaBonus;
  }

  return { ledger: { coins, reserve, pools: { ...l.pools, [voyage]: 0 } }, delta, toReserve, athenaBonus };
}

/**
 * 진행자 직접 수정 (C-06). +는 예비금에서 가져오고(예비금 한도까지) −는 예비금으로 돌려준다.
 * 팀 금화는 마이너스가 될 수 있다 (D41). 예비금은 0 미만이 되지 않는다.
 */
export function adjustCoins(l: Ledger, teamId: TeamId, amount: number): Ledger {
  // 예비금이 0 이하면 가산은 0 (가산이 오히려 금화를 빼앗지 않게)
  const moved = amount >= 0 ? Math.max(0, Math.min(amount, l.reserve)) : amount;
  return { ...l, coins: { ...l.coins, [teamId]: l.coins[teamId] + moved }, reserve: l.reserve - moved };
}

/** 팀 해체·병합 (T-04): from 팀 금화를 into 팀에 합산 */
export function mergeTeam(l: Ledger, fromId: TeamId, intoId: TeamId): Ledger {
  return { ...l, coins: { ...l.coins, [fromId]: 0, [intoId]: l.coins[intoId] + l.coins[fromId] } };
}
