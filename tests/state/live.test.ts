import { describe, expect, test } from 'vitest';
import { ledgerTotal, TOTAL_COINS } from '../../src/engine/ledger';
import { drawTeam, manualEvent, resolveTreasure, rollEvent, skipSlots, usedEvents } from '../../src/state/actions';
import { DEFAULT_ZOOM_FOCUS, drawWord, openCategories, questionCount, scoresFromMarks, startGame, zoomBox } from '../../src/games/logic';
import { createInitialState } from '../../src/state/initial';
import { newTimer, pauseTimer, remainingMs, startTimer } from '../../src/state/timer';

/** 항상 같은 값을 내는 난수 (0 → 후보 첫 번째) */
const first = () => 0;

describe('timer', () => {
  test('시작 → 경과 → 일시정지 → 재개', () => {
    let t = newTimer(30_000);
    expect(remainingMs(t, 0)).toBe(30_000);
    t = startTimer(t, 1_000);
    expect(remainingMs(t, 11_000)).toBe(20_000);
    t = pauseTimer(t, 11_000);
    expect(remainingMs(t, 99_000)).toBe(20_000);
    t = startTimer(t, 100_000);
    expect(remainingMs(t, 125_000)).toBe(0);
  });
});

describe('이벤트 슬롯', () => {
  test('룰렛: 이벤트·팀을 뽑아 기록하고 즉시 효과 적용', () => {
    // first 난수 → 슬롯1 후보 첫 번째 = 순풍, 팀 1
    const r = rollEvent(createInitialState(10), 1, first);
    const slot = r.state.events.slots[0];
    expect(slot).toMatchObject({ slot: 1, eventId: 'fairWind', teamId: 1, skipped: false });
    expect(r.state.ledger.coins[1]).toBe(3);
    expect(r.delta).toEqual({ 1: 3 });
    expect(r.state.events.lastTeamId).toBe(1);
  });

  test('다음 슬롯은 이미 나온 이벤트만 제외하고, 같은 팀은 다시 걸릴 수 있다 (D40)', () => {
    const a = rollEvent(createInitialState(10), 1, first).state;
    const b = rollEvent(a, 2, first).state;
    expect(b.events.slots[1].teamId).toBe(1);
    expect(b.events.slots[1].eventId).not.toBe('fairWind');
    expect(usedEvents(b)).toHaveLength(2);
  });

  test('보물섬 미션은 성공 버튼을 눌러야 +4', () => {
    const s = manualEvent(createInitialState(10), 2, 'treasure', 5, null).state;
    expect(s.ledger.coins[5]).toBe(0);
    const r = resolveTreasure(s, 2, true);
    expect(r.state.ledger.coins[5]).toBe(4);
    expect(r.state.events.slots[0].success).toBe(true);
    expect(() => resolveTreasure(r.state, 2, true)).toThrow();
  });

  test('아테나의 가호는 이벤트 때 바로 +2, 결과 확정 때 더 붙지 않는다', () => {
    const s = manualEvent(createInitialState(10), 3, 'athena', 4, null).state;
    expect(s.ledger.coins[4]).toBe(2);
    expect(s.events.slots[0].amount).toBe(2);
    expect(s.events.athenaTeamId).toBeNull();
  });

  test('칼립소: 상대 팀과 금화 맞교환, 총량 유지', () => {
    let s = manualEvent(createInitialState(10), 1, 'fairWind', 2, null).state;
    s = manualEvent(s, 2, 'calypso', 3, 2).state;
    expect(s.ledger.coins[3]).toBe(3);
    expect(s.ledger.coins[2]).toBe(0);
    expect(ledgerTotal(s.ledger)).toBe(TOTAL_COINS);
  });

  test('이미 결과가 있는 슬롯은 다시 뽑을 수 없다', () => {
    const s = rollEvent(createInitialState(10), 1, first).state;
    expect(() => rollEvent(s, 1, first)).toThrow();
  });

  test('건너뛰기: 빈 슬롯을 skipped로 채운다', () => {
    const s = skipSlots(rollEvent(createInitialState(10), 1, first).state, [1, 2, 3]);
    expect(s.events.slots.map((x) => [x.slot, x.skipped])).toEqual([
      [1, false],
      [2, true],
      [3, true],
    ]);
  });
});

describe('이벤트 2단계 추첨 (D33: 팀 먼저, 룰렛 나중)', () => {
  const last = () => 0.999;

  test('팀 추첨: 대상 팀만 정해 두고 금화·슬롯 기록은 그대로', () => {
    const s = drawTeam(createInitialState(10), 1, last);
    expect(s.events.pending).toEqual({ slot: 1, teamId: 10 });
    expect(s.events.slots).toEqual([]);
    expect(s.ledger).toEqual(createInitialState(10).ledger);
  });

  test('팀 추첨은 직전 대상 팀도 후보에 넣는다 (D40)', () => {
    const a = manualEvent(createInitialState(10), 1, 'fog', 10, null).state;
    expect(drawTeam(a, 2, last).events.pending!.teamId).toBe(10);
  });

  test('룰렛은 추첨된 팀에게 이벤트를 주고 대기 팀을 비운다', () => {
    const s = rollEvent(drawTeam(createInitialState(10), 1, last), 1, first).state;
    expect(s.events.slots[0]).toMatchObject({ slot: 1, eventId: 'fairWind', teamId: 10 });
    expect(s.events.pending).toBeNull();
  });

  test('같은 슬롯에서 팀을 두 번 뽑거나, 끝난 슬롯에서 뽑을 수 없다', () => {
    const s = drawTeam(createInitialState(10), 1, last);
    expect(() => drawTeam(s, 1, last)).toThrow();
    expect(() => drawTeam(rollEvent(s, 1, first).state, 1, last)).toThrow();
  });

  test('직접 지정·건너뛰기를 하면 대기 팀이 지워진다', () => {
    const s = drawTeam(createInitialState(10), 1, last);
    expect(manualEvent(s, 1, 'fog', 3, null).state.events.pending).toBeNull();
    expect(skipSlots(s, [1]).events.pending).toBeNull();
  });
});

describe('게임 공통', () => {
  test('문제 수: 설정값(기본 8/11/12)을 따르고, 등록된 문제 수를 넘지 않음 (D50)', () => {
    const s = createInitialState();
    const q = {
      ...s.questions,
      zoom: Array(10).fill({ image: '', answer: '' }),
      song: Array(12).fill({ src: '', start: 0, highlight: 0, title: '' }),
      ox: Array(12).fill({ text: '', answer: 'O' }),
    };
    const full = { ...s, questions: q };
    expect(questionCount(full, 'voyage1')).toBe(8);
    expect(questionCount(full, 'voyage3')).toBe(11);
    expect(questionCount(full, 'voyage4')).toBe(12);
    const set = { ...full, settings: { ...full.settings, counts: { zoom: 6, song: 20, ox: 8 } } };
    expect(questionCount(set, 'voyage1')).toBe(6);
    expect(questionCount(set, 'voyage3')).toBe(12);
    expect(questionCount(set, 'voyage4')).toBe(8);
    expect(questionCount(s, 'voyage1')).toBe(0);
  });

  test('확대 사진: 스크린에 보이는 영역 (중심 지점은 제자리, 배율만큼 좁아짐)', () => {
    expect(zoomBox(DEFAULT_ZOOM_FOCUS)).toEqual({ left: 0.375, top: 0.375, size: 0.25 });
    expect(zoomBox({ x: 0, y: 1, scale: 2 })).toEqual({ left: 0, top: 0.5, size: 0.5 });
  });

  test('문제별 정답 팀 체크 → 팀별 정답 수', () => {
    expect(scoresFromMarks({ 0: [1, 2], 1: [2] }, [1, 2, 3])).toEqual({ 1: 1, 2: 2, 3: 0 });
  });

  const W = [
    { category: '동물', word: '코끼리' },
    { category: '동물', word: '펭귄' },
    { category: '스포츠', word: '볼링' },
    { category: '악기', word: '드럼' },
  ];

  test('제시어는 고른 분야 안에서, 이미 나온 것을 빼고 뽑고, 다 쓰면 null (D54)', () => {
    expect(drawWord(W, ['코끼리'], first, '동물')).toBe('펭귄');
    expect(drawWord(W, ['코끼리', '펭귄'], first, '동물')).toBeNull();
    expect(drawWord(W, [], first, '스포츠')).toBe('볼링');
  });

  test('분야 선착순 (D54): 고른 분야는 빠지고, 다 팔리면 단어가 남은 분야를 다시 고를 수 있다', () => {
    expect(openCategories(W, {}, [])).toEqual(['동물', '스포츠', '악기']);
    expect(openCategories(W, { 동물: 1 }, [])).toEqual(['스포츠', '악기']);
    expect(openCategories(W, { 동물: 1, 스포츠: 2, 악기: 3 }, ['볼링', '드럼'])).toEqual(['동물']);
  });

  test('게임 시작 상태', () => {
    const g = startGame('voyage2');
    expect(g).toMatchObject({ voyage: 'voyage2', index: 0, step: 'ready', timer: null, marks: {} });
  });
});
