// 타이머: 종료 시각만 저장해 두 창이 같은 시계로 남은 시간을 계산한다 (새로고침에도 유지)

export interface Timer {
  durationMs: number;
  /** 진행 중이면 종료 시각(epoch ms), 멈춰 있으면 null */
  endsAt: number | null;
  /** 멈춰 있을 때 남은 시간 */
  leftMs: number;
}

export const newTimer = (ms: number): Timer => ({ durationMs: ms, endsAt: null, leftMs: ms });

export const startTimer = (t: Timer, now: number): Timer => (t.endsAt ? t : { ...t, endsAt: now + t.leftMs });

export const pauseTimer = (t: Timer, now: number): Timer => (t.endsAt ? { ...t, endsAt: null, leftMs: Math.max(0, t.endsAt - now) } : t);

export const toggleTimer = (t: Timer, now: number): Timer => (t.endsAt ? pauseTimer(t, now) : startTimer(t, now));

/** 진행 중에 시간 더하기·빼기 (D50). 남은 시간은 0 아래로 내려가지 않는다 */
export function addTime(t: Timer, ms: number, now: number): Timer {
  const left = Math.max(0, remainingMs(t, now) + ms);
  return { durationMs: Math.max(1, t.durationMs + ms), endsAt: t.endsAt ? now + left : null, leftMs: left };
}

export const remainingMs = (t: Timer, now: number): number => (t.endsAt ? Math.max(0, t.endsAt - now) : t.leftMs);
