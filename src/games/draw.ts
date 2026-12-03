// 이벤트 추첨 연출의 시간표 (D33). 진행자 창(딱딱 소리)과 스크린 창(불빛·조타륜)이 같은 함수로 같은 시간표를 계산한다
import { EVENT_IDS, type EventId } from '../engine/events';

/** 팀 추첨: 포스터가 하나씩 탈락하고 남은 3팀 사이를 불빛이 도는 시간 (D68) */
export const TEAM_DRAW_MS = 7000;
/** 팀 추첨 슬로우모션: 마지막 불빛 3번(대상 → 옆 → 대상)에 쓰는 시간. 이 동안 포스터 벽이 확대된다 */
export const TEAM_TAIL_MS = 2400;
/** 조타륜 회전 시간 (D68: 끝 무렵 경계 앞에서 기어가다 넘어간다) */
export const WHEEL_MS = 8000;
/** 해적·선원 교환·칼립소의 상대 팀 추첨 시간 (조타륜이 멈춘 뒤 OTHER_GAP_MS 쉬고 이어서, 같은 탈락식을 짧게) */
export const OTHER_DRAW_MS = 3500;
export const OTHER_GAP_MS = 400;
/** 불빛이 멈춘 뒤 단검이 꽂히기까지의 정적 */
export const HIT_PAUSE_MS = 500;
/** 마지막 추첨이 멈춘 뒤 결과 두루마리가 펼쳐지기까지의 정적 (이때 BGM도 거의 끈다) */
export const REVEAL_HOLD_MS = 1000;
/** 탈락식 추첨에서 끝까지 남기는 팀 수와, 전체 시간 중 탈락에 쓰는 비율 */
export const FINALISTS = 3;
const ELIM_SHARE = 0.45;

/** 조타륜을 돌린 순간부터 결과 공개까지(ms). 상대 팀 추첨이 있으면 그 단검이 꽂힌 뒤 정적 */
export const revealDelay = (hasOther: boolean) => WHEEL_MS + (hasOther ? OTHER_GAP_MS + OTHER_DRAW_MS + HIT_PAUSE_MS : 0) + REVEAL_HOLD_MS;

/** 결과 연출 분위기: 좋음 = 금화 비, 나쁨 = 번개 */
export const EVENT_MOOD: Record<EventId, 'good' | 'bad' | 'neutral'> = {
  fairWind: 'good',
  treasure: 'good',
  athena: 'good',
  poseidon: 'bad',
  pirates: 'bad',
  calypso: 'bad',
  crewSwap: 'neutral',
  fog: 'neutral',
};

/**
 * 불빛 일정: 후보 count개를 0번부터 한 칸씩 돌며 점점 느려지다가,
 * target을 한 칸 지나쳤다가 되돌아와 멈춘다(덜컹). i = 후보 순번, at = 시작부터 ms
 */
export function hopSchedule(count: number, target: number, ms: number, loops = 2): { i: number; at: number }[] {
  if (count <= 1) return [{ i: 0, at: 0 }, { i: 0, at: ms }];
  const hops = loops * count + target;
  // t = (k/K)^1.8 → 간격이 점점 넓어짐. 전체의 88%에서 target 도착
  const run = Array.from({ length: hops + 1 }, (_, k) => ({ i: k % count, at: ms * 0.88 * (k / hops) ** 1.8 }));
  return [...run, { i: (target + 1) % count, at: ms * 0.94 }, { i: target, at: ms }];
}

/**
 * 탈락식 추첨 계획 (D68). 앞 45% 동안 대상이 아닌 팀이 하나씩 탈락해 FINALISTS팀이 남고,
 * 나머지 시간 동안 불빛이 남은 팀(벽 순서) 사이를 돌다 target에서 멈춘다.
 * 탈락 순서는 (팀, 대상)으로 정해지는 고정 순서라 진행자 창과 스크린이 따로 계산해도 같다
 */
export function drawPlan(ids: number[], target: number, ms: number, keep = FINALISTS, tail = 0) {
  const rank = (id: number) => (id * 7919 + target * 104729) % 1009;
  const outIds = ids
    .filter((id) => id !== target)
    .sort((a, b) => rank(a) - rank(b) || a - b)
    .slice(0, Math.max(0, ids.length - keep));
  const finalists = ids.filter((id) => !outIds.includes(id));
  const elim = outIds.length ? ms * ELIM_SHARE : 0;
  const out = outIds.map((id, k) => ({ id, at: (elim * (k + 1)) / outIds.length }));
  const span = ms - elim;
  const hops = hopSchedule(finalists.length, finalists.indexOf(target), span - tail, 3).map((h) => ({ id: finalists[h.i], at: elim + h.at }));
  // 슬로우모션 (tail > 0): 마지막 세 불빛(대상 도착 → 옆으로 미끄러짐 → 대상 복귀)을 남은 tail 동안 길게 늘인다
  if (tail > 0 && hops.length >= 3) {
    const from = elim + (span - tail) * 0.8;
    [0.3, 0.65, 1].forEach((f, j) => (hops[hops.length - 3 + j].at = from + (ms - from) * f));
  }
  return { out, finalists, hops };
}

/** 추첨 중 심장박동 (D68): 간격 0.45초 → 1초로 점점 느려지고, 소리는 0.5 → 1배로 커진다 */
export function heartbeats(ms: number): { at: number; gain: number }[] {
  const beats: { at: number; gain: number }[] = [];
  for (let at = 0; at < ms - 200; at += 450 + 550 * (at / ms)) beats.push({ at, gain: 0.5 + 0.5 * (at / ms) });
  return beats;
}

const SEG = 360 / EVENT_IDS.length;

/**
 * 조타륜 최종 회전량(도). 칸 i는 위(0°)에서 시계 방향으로 i*SEG~(i+1)*SEG.
 * 조타륜이 돌면 바늘 아래 칸은 번호가 줄어드는 쪽으로 지나가므로, 5바퀴 돈 뒤
 * 직전 칸(i+1)과의 경계를 막 넘어 그 칸 안쪽 3~6°(슬롯마다 다름)에 멈춘다 (D68 아슬아슬)
 */
export function wheelEnd(e: EventId, slot: number): number {
  const inside = 3 + ((slot * 37) % 4);
  return 360 * 5 - ((EVENT_IDS.indexOf(e) + 1) * SEG - inside);
}

/** 마지막에 기어가는 각도: 경계 4~7° 앞(직전 칸)에서 거의 멈췄다가 넘어간다 */
const CRAWL = 10;
/** 전체 시간 중 기어가기 직전까지의 비율. 남은 37.5%(8초 중 3초)가 슬로우모션 */
const RUN = 0.625;
/** 슬로우모션(기어가기)이 시작되는 시각(ms). 스크린은 이때부터 조타륜을 확대하고, 진행자 창은 심장박동을 낸다 */
export const WHEEL_CRAWL_AT = WHEEL_MS * RUN;

/**
 * t(ms) 시점의 조타륜 회전량. 빠르게 돌다 느려져 목표 10° 앞에서 멈칫하고,
 * 남은 3초 동안 q³으로 기어간다(처음엔 거의 멈춘 듯, 끝에서야 경계를 넘는다)
 */
export function wheelAngle(t: number, end: number, ms: number): number {
  const p = Math.min(1, Math.max(0, t / ms));
  if (p <= RUN) return (end - CRAWL) * (1 - (1 - p / RUN) ** 3);
  const q = (p - RUN) / (1 - RUN);
  return end - CRAWL + CRAWL * q ** 3;
}

/** 손잡이(45°)가 바늘을 지나는 시각들(ms). 딱딱 소리용. 5ms 간격으로 훑는다 */
export function wheelTicks(end: number, ms: number): number[] {
  const ticks: number[] = [];
  let prev = 0;
  for (let t = 5; t <= ms; t += 5) {
    const cur = Math.floor(wheelAngle(t, end, ms) / SEG);
    if (cur !== prev) ticks.push(t);
    prev = cur;
  }
  return ticks;
}

// ---------- 몸으로 말해요 다음 팀 추첨: 키르케의 마법 솥 (D69) ----------
/** 솥 추첨 전체 시간: 거품이 끓다 터지고, 남은 두 거품의 슬로우모션 대결 뒤 당첨 거품이 부풀어 이름이 드러날 때까지 */
export const CAULDRON_MS = 6000;
/** 처음 거품이 터지기 전 보글보글 끓는 시간 */
const BOIL_MS = 500;
/** 두 거품만 남을 때까지 터뜨리는 데 쓰는 끝 시각 */
const ELIM_END = 2400;
/** 남은 두 거품이 가운데로 모이기 시작하는 시각, 그중 하나가 터지는 시각, 당첨 거품이 부푸는 시각 */
const DUEL_AT = 2700;
const LAST_POP = 4500;
const RISE_AT = 4800;

/**
 * 솥 추첨 계획. 당첨이 아닌 팀 거품이 하나씩 터지는데 간격이 점점 벌어져(마지막 두세 개는 아슬아슬)
 * POP_END에 마지막 거품이 터지고, rise에 당첨 거품이 부풀기 시작해 ms에 이름이 드러난다.
 * 터지는 순서는 (팀, 당첨 팀)으로 정해지는 고정 순서라 진행자 창(소리)과 스크린(그림)이 같게 계산한다
 */
export function cauldronPlan(ids: number[], target: number): { pops: { id: number; at: number }[]; duel: number; rise: number } {
  const rank = (id: number) => (id * 7919 + target * 104729) % 1009;
  const out = ids.filter((id) => id !== target).sort((a, b) => rank(a) - rank(b) || a - b);
  // 마지막 하나(라이벌)를 빼고 BOIL~ELIM_END 사이에 터뜨린다. t^1.6: 앞쪽은 빠르게 연달아, 뒤로 갈수록 간격이 넓어진다
  const early = out.slice(0, -1);
  const span = ELIM_END - BOIL_MS;
  const pops = early.map((id, k) => ({ id, at: BOIL_MS + span * ((k + 1) / early.length) ** 1.6 }));
  // 슬로우모션 대결: 당첨 거품과 라이벌이 가운데로 모여 흔들리다 라이벌이 터진다
  if (out.length) pops.push({ id: out[out.length - 1], at: LAST_POP });
  return { pops, duel: DUEL_AT, rise: RISE_AT };
}
