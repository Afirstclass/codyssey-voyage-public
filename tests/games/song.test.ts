import { describe, expect, test } from 'vitest';
import { clipForKey, SONG_CLIPS, startGame } from '../../src/games/logic';
import { normalizeState } from '../../src/state/backup';
import { createInitialState } from '../../src/state/initial';

describe('노래 퀴즈 듣기 길이 버튼', () => {
  test('0.1초부터 1.0초까지 0.1초 간격 10개', () => {
    expect(SONG_CLIPS).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]);
  });

  test('숫자 키 1~9는 0.1~0.9초, 0은 1.0초', () => {
    expect(clipForKey('1')).toBe(0.1);
    expect(clipForKey('5')).toBe(0.5);
    expect(clipForKey('9')).toBe(0.9);
    expect(clipForKey('0')).toBe(1.0);
  });

  test('숫자가 아닌 키는 null', () => {
    expect(clipForKey('a')).toBeNull();
    expect(clipForKey(' ')).toBeNull();
    expect(clipForKey('10')).toBeNull();
  });
});

describe('예전 저장본의 노래 퀴즈 단계', () => {
  test('1초·생각·3초 단계는 문제 단계로 바뀌고 상의 타이머는 멈춘 채 설정 길이로', () => {
    for (const step of ['clip1', 'think1', 'clip3', 'think2']) {
      const s = createInitialState();
      s.phase = 'voyage3';
      s.live.game = { ...startGame('voyage3'), index: 2, step };
      const n = normalizeState(s);
      expect(n.live.game?.step).toBe('question');
      expect(n.live.game?.index).toBe(2);
      expect(n.live.game?.timer).toEqual({ durationMs: 15_000, endsAt: null, leftMs: 15_000 });
    }
  });

  test('정답 공개(reveal)와 다른 게임은 그대로', () => {
    const s = createInitialState();
    s.live.game = { ...startGame('voyage3'), step: 'reveal' };
    expect(normalizeState(s).live.game?.step).toBe('reveal');
    s.live.game = { ...startGame('voyage1'), step: 'question' };
    expect(normalizeState(s).live.game?.step).toBe('question');
  });

  test('예전 저장본에 노래 상의 시간이 없으면 기본 15초', () => {
    const s = createInitialState();
    delete (s.settings.times as Partial<typeof s.settings.times>).song;
    expect(normalizeState(s).settings.times.song).toBe(15);
  });
});
