// 오프닝 진행 (D35, D36): 승선에 들어가면 컷 4개(승선 명단 → 세계관 → 항해 규칙 → 항로)를 보여 준다.
// 진행자가 컷마다 설명할 수 있도록 저절로 넘어가지 않고, 진행자 Space로만 다음 컷으로 간다

export const OPENING_CUTS = 4;

export interface Opening {
  /** 지금 컷 번호. OPENING_CUTS면 오프닝이 끝난 것 */
  cut: number;
  /** 이 컷으로 넘어온 시각 (기록용) */
  at: number;
}

/** 지금 보여 줄 컷 번호. OPENING_CUTS면 오프닝이 끝난 것 */
export function openingCut(o: Opening | null | undefined): number {
  return o ? Math.min(OPENING_CUTS, o.cut) : OPENING_CUTS;
}

/** 다음 컷으로 넘기기 */
export function skipOpening(o: Opening, now: number): Opening {
  return { cut: Math.min(OPENING_CUTS, openingCut(o) + 1), at: now };
}
