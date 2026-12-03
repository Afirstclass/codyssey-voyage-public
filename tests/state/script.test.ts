import { describe, expect, test } from 'vitest';
import { startGame } from '../../src/games/logic';
import { createInitialState } from '../../src/state/initial';
import { currentScript, SCRIPT_SCENES, scriptKey, scriptLines, setScript } from '../../src/host/script';
import { PHASES } from '../../src/state/types';

describe('진행자 대본', () => {
  test('모든 단계에 대본이 있다 (장면 키가 기본 대본 목록에 있음)', () => {
    const keys = new Set(SCRIPT_SCENES.map((x) => x.key));
    for (const phase of PHASES) {
      const s = createInitialState();
      s.phase = phase;
      if (phase === 'boarding') s.live.opening = { cut: 0, at: 0 };
      expect(keys.has(scriptKey(s)), `${phase} → ${scriptKey(s)}`).toBe(true);
    }
  });

  test('게임 단계별로 다른 대본', () => {
    const s = createInitialState();
    s.phase = 'voyage3';
    s.live.game = startGame('voyage3');
    expect(scriptKey(s)).toBe('voyage3:ready');
    s.live.game = { ...s.live.game, step: 'question' };
    expect(scriptKey(s)).toBe('voyage3:question');
    s.live.game = { ...s.live.game, step: 'reveal' };
    expect(scriptKey(s)).toBe('voyage3:reveal');
  });

  test('몸으로 말해요: 첫 대기는 규칙, 다음 팀 대기는 다음 팀 안내', () => {
    const s = createInitialState();
    s.phase = 'voyage2';
    s.live.game = startGame('voyage2');
    expect(scriptKey(s)).toBe('voyage2:ready');
    s.live.game = { ...s.live.game, index: 1 };
    expect(scriptKey(s)).toBe('voyage2:next');
  });

  test('OX 패자부활, 결과 확정 뒤, 결과 발표', () => {
    const s = createInitialState();
    s.phase = 'voyage4';
    s.live.game = { ...startGame('voyage4'), step: 'question', revival: true };
    expect(scriptKey(s)).toBe('voyage4:revival');
    s.games.voyage4.confirmed = true;
    expect(scriptKey(s)).toBe('confirmed');
    s.live.reveal = { voyage: 'voyage4', groups: [], shown: 0 } as never;
    expect(scriptKey(s)).toBe('reveal');
  });

  test('이벤트: 추첨 전 → 장기자랑 판정 전 → 결과', () => {
    const s = createInitialState();
    s.phase = 'event1';
    expect(scriptKey(s)).toBe('event:draw');
    const r = { slot: 1, eventId: 'treasure' as const, teamId: 1, otherId: null, skipped: false, success: null };
    s.events.slots = [r];
    expect(scriptKey(s)).toBe('event:treasure');
    s.events.slots = [{ ...r, success: true }];
    expect(scriptKey(s)).toBe('event:result');
  });

  test('고친 문구가 있으면 그것을, 비우거나 기본과 같으면 기본 대본', () => {
    let s = createInitialState();
    s.phase = 'maintenance';
    const base = currentScript(s).text;
    s = setScript(s, 'maintenance', '  5분 쉬어요  ');
    expect(currentScript(s).text).toBe('5분 쉬어요');
    s = setScript(s, 'maintenance', '');
    expect(currentScript(s).text).toBe(base);
    s = setScript(s, 'maintenance', base);
    expect(s.scripts).toEqual({});
  });
});

describe('박수·함성 유도 줄', () => {
  test('!로 시작하는 줄은 유도 줄, 나머지는 멘트 (앞뒤 공백·빈 줄 무시)', () => {
    expect(scriptLines('정답 공개!\n  !맞힌 팀에게 큰 박수!\n\n다음 문제')).toEqual([
      { cue: false, text: '정답 공개!' },
      { cue: true, text: '맞힌 팀에게 큰 박수!' },
      { cue: false, text: '다음 문제' },
    ]);
  });

  test('기본 대본: 출항·정답 공개·이벤트 결과·결과 발표·종료에 유도 줄이 있다', () => {
    const cues = new Map(SCRIPT_SCENES.map((x) => [x.key, scriptLines(x.text).some((l) => l.cue)]));
    for (const key of ['departure', 'voyage1:reveal', 'voyage3:reveal', 'voyage4:reveal', 'event:result', 'reveal', 'arrival', 'end']) expect(cues.get(key), key).toBe(true);
  });
});

describe('상품 증정 멘트', () => {
  test('상품 풀 표의 순위별 특별 상품·공통 상품으로 채우고, 표가 비었으면 기본 낱말 (D70)', () => {
    let s = createInitialState();
    s.phase = 'end';
    const filled = currentScript(s).text;
    expect(filled).toContain('1등 머플러');
    expect(filled).toContain('2등 담요');
    expect(filled).toContain('금화 초콜릿·핫팩·핫초코');
    expect(filled).not.toContain('{');
    s = { ...s, settings: { ...s.settings, prizeTable: '' } };
    expect(currentScript(s).text).toContain('1등 상품');
  });
});
