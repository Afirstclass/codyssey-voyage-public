// 지급표 생성과 동점 분배 (순수 함수, DOM 접근 금지)

export type TeamId = number;
/** 팀 ID → 게임 점수 (높을수록 상위). 정답 수, 생존 비율 등 */
export type Scores = Record<TeamId, number>;

/** 10팀 합의 프리셋 (CLAUDE.md 확정 규칙). 키 = 풀 크기 */
const PRESET_10: Record<number, number[]> = {
  50: [10, 8, 7, 6, 5, 4, 4, 3, 2, 1],
  70: [14, 11, 10, 8, 7, 6, 5, 4, 3, 2],
};

/**
 * 팀 수 n, 풀 pool에 대한 순위별 지급표 (index 0 = 1등).
 * 1) 가중치 w_i = n − i + 1
 * 2) pool × w_i / Σw 버림
 * 3) 남은 금화를 소수점 큰 순위부터 1개씩 (소수점이 같으면 상위 순위 먼저)
 * 4) 꼴찌가 0이면 1등에서 1개를 옮긴다
 */
export function payoutTable(n: number, pool: number): number[] {
  if (n === 10 && PRESET_10[pool]) return [...PRESET_10[pool]];

  const sumW = (n * (n + 1)) / 2;
  const exact = Array.from({ length: n }, (_, i) => (pool * (n - i)) / sumW);
  const table = exact.map(Math.floor);

  let left = pool - table.reduce((a, b) => a + b, 0);
  const byFraction = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of byFraction) {
    if (left === 0) break;
    table[i]++;
    left--;
  }

  if (table[n - 1] === 0) {
    table[0]--;
    table[n - 1] = 1;
  }
  return table;
}

/** 부동소수 점수(생존 비율 등) 비교용 허용 오차 */
const EPS = 1e-9;

/**
 * 점수와 지급표로 팀별 지급 금화를 계산한다.
 * 동점 팀들은 자신들이 차지한 순위 구간의 금화를 합쳐 균등 분배하고,
 * 나누어떨어지지 않는 나머지는 예비금(toReserve)으로 보낸다.
 */
export function distribute(scores: Scores, table: number[]): { awards: Record<TeamId, number>; toReserve: number } {
  const sorted = Object.entries(scores)
    .map(([id, score]) => ({ id: Number(id), score }))
    .sort((a, b) => b.score - a.score);

  const awards: Record<TeamId, number> = {};
  let toReserve = 0;

  // 같은 점수 묶음 단위로 순위 구간 [start, end)를 잡아 분배
  for (let start = 0; start < sorted.length; ) {
    let end = start + 1;
    while (end < sorted.length && Math.abs(sorted[end].score - sorted[start].score) < EPS) end++;

    const groupPot = table.slice(start, end).reduce((a, b) => a + b, 0);
    const each = Math.floor(groupPot / (end - start));
    for (let k = start; k < end; k++) awards[sorted[k].id] = each;
    toReserve += groupPot - each * (end - start);

    start = end;
  }
  return { awards, toReserve };
}
