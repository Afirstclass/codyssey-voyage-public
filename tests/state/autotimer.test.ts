// 장면을 넘기자마자 도는 타이머 (D63): 확대 사진·OX·몸으로 말해요는 자동, 노래 퀴즈는 수동
import { describe, expect, test, vi } from 'vitest';
import { gameControls } from '../../src/host/gameControls';
import { createInitialState } from '../../src/state/initial';
import { Store, type KeyValueStorage } from '../../src/state/store';
import type { PhaseId } from '../../src/state/types';
import type { Sync } from '../../src/sync/channel';

// 정답 효과음(D67)은 Node에 AudioContext가 없어 끈다
vi.mock('../../src/audio/audio', async (orig) => ({ ...(await orig<typeof import('../../src/audio/audio')>()), playSfx: () => {} }));

const memory = (): KeyValueStorage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};
/** 스크린 창 없이: 신호는 버린다 */
const noSync = { cue: () => {}, publish: () => {} } as unknown as Sync;

/** 문제를 등록하고 그 항해 단계에 들어간 상태 */
function setup(phase: PhaseId) {
  const s = createInitialState(3);
  s.phase = phase;
  s.questions.zoom = [{ image: 'a.webp', answer: 'A' }, { image: 'b.webp', answer: 'B' }];
  s.questions.ox = [{ text: 'q1', answer: 'O' }, { text: 'q2', answer: 'X' }];
  s.questions.oxRevival = [{ text: 'r', answer: 'O' }];
  s.questions.song = [{ audio: 's.mp3', start: 0, highlight: 0, answer: 'S' }];
  s.questions.charades = [{ category: '동물', word: '고양이' }];
  const store = new Store(memory(), s);
  const gc = gameControls(store, noSync, () => {});
  store.set(gc.ensureGame);
  return { store, gc, running: () => store.state.live.game!.timer?.endsAt != null };
}

describe('타이머 자동 시작', () => {
  test('확대 사진: 1번 문제, 보통·쉬움 단계, 다음 문제마다 바로 돈다', () => {
    const { gc, store, running } = setup('voyage1');
    gc.next(); // 규칙 → 1번 어려움
    expect(running()).toBe(true);
    gc.next(); // 보통
    expect(store.state.live.game!.stage).toBe(1);
    expect(running()).toBe(true);
    gc.next(); // 쉬움
    gc.next(); // 정답 공개: 멈춤
    expect(running()).toBe(false);
    gc.next(); // 2번 문제
    expect(store.state.live.game!.index).toBe(1);
    expect(running()).toBe(true);
  });

  test('OX: 문제가 뜨면 바로 10초가 돈다 (패자부활 문제 포함)', () => {
    const { gc, store, running } = setup('voyage4');
    gc.next(); // 1번
    expect(running()).toBe(true);
    gc.acts.revival({} as never);
    expect(store.state.live.game!.revival).toBe(true);
    expect(running()).toBe(true);
    gc.next(); // 다음 문제
    expect(running()).toBe(true);
  });

  test('몸으로 말해요: 분야를 고르면 바로 2분이 돈다', () => {
    const { gc, store, running } = setup('voyage2');
    gc.acts.turn({ dataset: { team: '1' } } as never);
    expect(store.state.live.game!.step).toBe('pick');
    gc.acts.pickCategory({ dataset: { cat: '동물' } } as never);
    expect(store.state.live.game!.step).toBe('turn');
    expect(running()).toBe(true);
  });

  test('노래 퀴즈: 상의 타이머는 수동 그대로 (멈춘 채 준비)', () => {
    const { gc, running } = setup('voyage3');
    gc.next();
    expect(running()).toBe(false);
  });
});

// 확대 사진 선착순 (D65): 화이트보드로 답을 들어 다른 팀 답이 보이므로, 맞힌 팀이 나온 단계에서 문제를 끝낸다
describe('확대 사진: 맞힌 팀이 나온 단계에서 정답 공개', () => {
  const mark = (gc: ReturnType<typeof setup>['gc'], team: number) => gc.acts.mark({ dataset: { team: String(team) } } as never);

  test('어려움에서 두 팀이 맞히면 둘 다 3점, Space는 다음 단계가 아니라 정답 공개', () => {
    const { gc, store } = setup('voyage1');
    gc.next(); // 1번 어려움
    mark(gc, 1);
    mark(gc, 2);
    gc.next();
    const g = store.state.live.game!;
    expect(g.step).toBe('reveal');
    expect(g.stage).toBe(0);
    expect(store.state.games.voyage1.scores).toMatchObject({ 1: 3, 2: 3, 3: 0 });
    gc.next(); // 2번 문제
    expect(store.state.live.game!.index).toBe(1);
    expect(store.state.live.game!.stage).toBe(0);
  });

  test('맞힌 팀이 없으면 다음 단계로, 보통에서 맞히면 2점', () => {
    const { gc, store } = setup('voyage1');
    gc.next(); // 어려움
    gc.next(); // 아무도 못 맞힘 → 보통
    expect(store.state.live.game!.stage).toBe(1);
    mark(gc, 3);
    gc.next();
    expect(store.state.live.game!.step).toBe('reveal');
    expect(store.state.games.voyage1.scores[3]).toBe(2);
  });

  test('쉬움까지 아무도 못 맞히면 0점으로 정답 공개 후 다음 문제', () => {
    const { gc, store } = setup('voyage1');
    gc.next(); // 어려움
    gc.next(); // 보통
    gc.next(); // 쉬움
    gc.next(); // 정답 공개
    expect(store.state.live.game!.step).toBe('reveal');
    expect(Object.values(store.state.games.voyage1.scores).every((v) => v === 0)).toBe(true);
    gc.next();
    expect(store.state.live.game!.index).toBe(1);
  });

  test('정답 공개 뒤에 늦게 누른 팀은 공개한 단계의 점수', () => {
    const { gc, store } = setup('voyage1');
    gc.next(); // 어려움
    mark(gc, 1);
    gc.next(); // 정답 공개 (어려움)
    mark(gc, 2);
    expect(store.state.games.voyage1.scores[2]).toBe(3);
  });
});
