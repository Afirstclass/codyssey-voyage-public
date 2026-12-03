// 최종 순위: 금화 → OX 생존자 수 → 몸으로 말해요 맞힌 수 (X-04)
import type { TeamId } from './payout';

export interface FinalEntry {
  id: TeamId;
  coins: number;
  oxSurvivors: number;
  charades: number;
}

const compare = (a: FinalEntry, b: FinalEntry) => b.coins - a.coins || b.oxSurvivors - a.oxSurvivors || b.charades - a.charades;

/** 세 기준이 모두 같으면 공동 순위 (1, 1, 3 방식) */
export function finalRanking(entries: FinalEntry[]): (FinalEntry & { rank: number })[] {
  const sorted = [...entries].sort(compare);
  return sorted.map((e, i) => ({
    ...e,
    rank: i > 0 && compare(sorted[i - 1], e) === 0 ? sorted.findIndex((x) => compare(x, e) === 0) + 1 : i + 1,
  }));
}
