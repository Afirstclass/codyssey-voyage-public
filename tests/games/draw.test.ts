import { describe, expect, test } from 'vitest';
import { EVENT_IDS } from '../../src/engine/events';
import { CAULDRON_MS, cauldronPlan, drawPlan, heartbeats, TEAM_DRAW_MS, TEAM_TAIL_MS, WHEEL_CRAWL_AT, hopSchedule, WHEEL_MS, wheelAngle, wheelEnd, wheelTicks } from '../../src/games/draw';

test('불빛 일정: 0번에서 시작해 점점 느려지고, 한 칸 지나쳤다가 target에서 멈춘다', () => {
  const h = hopSchedule(9, 4, 3000);
  expect(h[0]).toEqual({ i: 0, at: 0 });
  expect(h.at(-1)).toEqual({ i: 4, at: 3000 });
  expect(h.at(-2)!.i).toBe(5);
  // 두 바퀴 이상 돈다
  expect(h.length).toBeGreaterThan(9 * 2);
  // 시간은 늘어나고, 덜컹 전까지 간격도 늘어난다
  const gaps = h.slice(1, -2).map((x, k) => x.at - h[k].at);
  gaps.slice(1).forEach((g, k) => expect(g).toBeGreaterThanOrEqual(gaps[k] - 1e-9));
  // 덜컹 전까지는 한 칸씩 순서대로
  h.slice(1, -2).forEach((x, k) => expect(x.i).toBe((h[k].i + 1) % 9));
});

test('불빛 일정: 후보가 하나면 그 자리에서 바로 멈춘다', () => {
  expect(hopSchedule(1, 0, 2000)).toEqual([{ i: 0, at: 0 }, { i: 0, at: 2000 }]);
});

test('조타륜: 직전 칸 경계를 아슬아슬하게 넘어 뽑힌 칸에 막 들어선 자리에 멈춘다 (D68)', () => {
  EVENT_IDS.forEach((e, i) => {
    for (const slot of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const end = wheelEnd(e, slot);
      // 바늘 아래 조타륜 각도 = -end. 칸 i는 i*45 ~ (i+1)*45, 바늘은 큰 쪽 경계에서 3~6도 안
      const top = (((-end) % 360) + 360) % 360;
      const inside = (i + 1) * 45 - top;
      expect(inside).toBeGreaterThanOrEqual(3);
      expect(inside).toBeLessThanOrEqual(6);
      expect(end).toBeGreaterThan(360 * 4);
    }
  });
});

test('조타륜 회전 (D68): 0에서 출발해 거꾸로 돌지 않고, 끝 무렵 경계 앞에서 기어가다 넘어 목표에서 멈춘다', () => {
  const end = wheelEnd('fog', 3);
  expect(wheelAngle(0, end, WHEEL_MS)).toBe(0);
  expect(wheelAngle(WHEEL_MS, end, WHEEL_MS)).toBeCloseTo(end);
  expect(wheelAngle(99999, end, WHEEL_MS)).toBeCloseTo(end);
  const a = Array.from({ length: 601 }, (_, k) => wheelAngle((k * WHEEL_MS) / 600, end, WHEEL_MS));
  a.slice(1).forEach((x, k) => expect(x).toBeGreaterThanOrEqual(a[k] - 1e-9));
  // 슬로우모션: 기어가기 시작(WHEEL_CRAWL_AT)부터 끝까지 3초 동안 12도도 못 가고, 그때는 아직 경계(목표 - 3~6도) 앞
  expect(WHEEL_MS - WHEEL_CRAWL_AT).toBeGreaterThanOrEqual(3000);
  expect(end - wheelAngle(WHEEL_CRAWL_AT, end, WHEEL_MS)).toBeLessThan(12);
  const inside = (EVENT_IDS.indexOf('fog') + 1) * 45 - ((((-end) % 360) + 360) % 360);
  expect(wheelAngle(WHEEL_CRAWL_AT, end, WHEEL_MS)).toBeLessThan(end - inside);
});

test('조타륜 슬로우모션 (D68): 모든 이벤트·슬롯에서 경계는 전체의 85% 이후에야 넘는다', () => {
  EVENT_IDS.forEach((e, i) => {
    for (const slot of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const end = wheelEnd(e, slot);
      const boundary = end - ((i + 1) * 45 - ((((-end) % 360) + 360) % 360));
      const cross = Array.from({ length: 801 }, (_, k) => (k * WHEEL_MS) / 800).find((t) => wheelAngle(t, end, WHEEL_MS) >= boundary)!;
      expect(cross).toBeGreaterThanOrEqual(WHEEL_MS * 0.85);
    }
  });
});

test('조타륜 딱딱 소리: 손잡이(45도)를 지날 때마다, 시간 순서대로', () => {
  const end = wheelEnd('athena', 1);
  const t = wheelTicks(end, WHEEL_MS);
  expect(t.length).toBeGreaterThanOrEqual(Math.floor(end / 45) - 1);
  t.slice(1).forEach((x, k) => expect(x).toBeGreaterThan(t[k]));
  expect(t.at(-1)!).toBeLessThanOrEqual(WHEEL_MS);
});

describe('탈락식 추첨 (D68)', () => {
  const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  test('팀 추첨 슬로우모션: 마지막 불빛 3번(대상 → 옆 → 대상)이 마지막 TEAM_TAIL_MS 안에 길게 머문다', () => {
    const p = drawPlan(ids, 5, TEAM_DRAW_MS, 3, TEAM_TAIL_MS);
    const last = p.hops.slice(-3);
    expect(last[0].id).toBe(5);
    expect(last[2]).toEqual({ id: 5, at: TEAM_DRAW_MS });
    expect(last[0].at).toBeGreaterThanOrEqual(TEAM_DRAW_MS - TEAM_TAIL_MS);
    expect(last[1].at - last[0].at).toBeGreaterThanOrEqual(TEAM_TAIL_MS / 4);
    expect(last[2].at - last[1].at).toBeGreaterThanOrEqual(TEAM_TAIL_MS / 4);
    p.hops.slice(1).forEach((h, k) => expect(h.at).toBeGreaterThanOrEqual(p.hops[k].at));
  });

  test('대상 포함 3팀만 남기고 나머지는 앞부분에서 하나씩 탈락, 불빛은 남은 팀만 돌다 대상에서 멈춘다', () => {
    for (const target of ids) {
      const p = drawPlan(ids, target, 5500);
      expect(p.finalists).toHaveLength(3);
      expect(p.finalists).toContain(target);
      expect(p.out.map((o) => o.id).sort((a, b) => a - b)).toEqual(ids.filter((id) => !p.finalists.includes(id)));
      p.out.slice(1).forEach((o, k) => expect(o.at).toBeGreaterThan(p.out[k].at));
      expect(p.out.at(-1)!.at).toBeLessThanOrEqual(p.hops[0].at);
      expect(p.hops.every((h) => p.finalists.includes(h.id))).toBe(true);
      expect(p.hops.at(-1)).toEqual({ id: target, at: 5500 });
      // 남은 팀은 벽 순서대로
      expect(p.finalists).toEqual([...p.finalists].sort((a, b) => ids.indexOf(a) - ids.indexOf(b)));
    }
  });
  test('같은 입력이면 같은 계획 (진행자 창과 스크린이 따로 계산해도 같다)', () => {
    expect(drawPlan(ids, 7, 5500)).toEqual(drawPlan([...ids], 7, 5500));
  });
  test('후보가 3팀 이하면 탈락 없이 처음부터 불빛', () => {
    const p = drawPlan([4, 9], 9, 3500);
    expect(p.out).toEqual([]);
    expect(p.finalists).toEqual([4, 9]);
    expect(p.hops[0].at).toBe(0);
    expect(p.hops.at(-1)).toEqual({ id: 9, at: 3500 });
  });
});

test('심장박동: 추첨 시간 안에서 점점 느려지고, 뒤로 갈수록 크게 (D68)', () => {
  const b = heartbeats(5500);
  expect(b.length).toBeGreaterThan(5);
  b.slice(1).forEach((x, k) => expect(x.at).toBeGreaterThan(b[k].at));
  const gaps = b.slice(1).map((x, k) => x.at - b[k].at);
  gaps.slice(1).forEach((g, k) => expect(g).toBeGreaterThanOrEqual(gaps[k]));
  expect(b.at(-1)!.at).toBeLessThan(5500);
  expect(b.at(-1)!.gain).toBeGreaterThan(b[0].gain);
});

describe('키르케 솥 추첨 (D69)', () => {
  const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

  test('당첨 팀만 빼고 모든 거품이 한 번씩, 점점 느리게 터진다', () => {
    const p = cauldronPlan(ids, 6);
    expect(p.pops.map((x) => x.id).sort((a, b) => a - b)).toEqual(ids.filter((id) => id !== 6));
    const gaps = p.pops.slice(1).map((x, k) => x.at - p.pops[k].at);
    expect(p.pops[0].at).toBeGreaterThan(0);
    gaps.slice(1).forEach((g, k) => expect(g).toBeGreaterThanOrEqual(gaps[k] - 1e-9));
    // 마지막 거품이 터진 뒤 당첨 거품이 부풀고, 연출 안에 끝난다
    expect(p.pops.at(-1)!.at).toBeLessThan(p.rise);
    expect(p.rise).toBeLessThan(CAULDRON_MS);
  });

  test('슬로우모션 대결: 남은 두 거품이 모인 뒤 1.5초가량 버티다 하나가 터진다', () => {
    const p = cauldronPlan(ids, 6);
    expect(CAULDRON_MS).toBe(6000);
    expect(p.pops.at(-2)!.at).toBeLessThan(p.duel);
    expect(p.pops.at(-1)!.at - p.duel).toBeGreaterThanOrEqual(1500);
    expect(cauldronPlan([3, 6], 6).pops).toEqual([{ id: 3, at: p.pops.at(-1)!.at }]);
  });

  test('두 창이 따로 계산해도 같은 순서', () => {
    expect(cauldronPlan(ids, 3)).toEqual(cauldronPlan([...ids].reverse(), 3));
  });

  test('남은 팀이 하나면 터질 거품 없이 바로 부푼다', () => {
    expect(cauldronPlan([5], 5).pops).toEqual([]);
  });
});
