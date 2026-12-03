import { expect, test } from 'vitest';
import { bgmFor, withFallback } from '../../src/audio/bgm';
import { manualEvent } from '../../src/state/actions';
import { createInitialState } from '../../src/state/initial';
import { startGame } from '../../src/games/logic';
import type { AppState, PhaseId } from '../../src/state/types';

const at = (phase: PhaseId, s: AppState = createInitialState()): AppState => ({ ...s, phase });

test('단계별 BGM 슬롯 (S-03)', () => {
  expect(bgmFor(at('setup'))).toEqual({ track: 'lobby', volume: 1 });
  expect(bgmFor(at('boarding')).track).toBe('opening');
  expect(bgmFor(at('voyage1')).track).toBe('cyclops');
  expect(bgmFor(at('maintenance')).track).toBe('sailing');
  expect(bgmFor(at('voyage4')).track).toBe('storm');
  expect(bgmFor(at('arrival')).track).toBe('return');
  // 다음 세션 홍보 장면은 캐럴, 파일이 없으면 항해 곡
  expect(bgmFor(at('promo')).track).toBe('christmas');
  expect(withFallback('christmas', () => false)).toBe('sailing');
});

test('이벤트: 결과 전에는 룰렛, 결과에 따라 폭풍·순풍', () => {
  expect(bgmFor(at('event1')).track).toBe('roulette');
  const storm = manualEvent(at('event1'), 1, 'poseidon', 1, null).state;
  expect(bgmFor(storm).track).toBe('storm');
  const wind = manualEvent(at('event1'), 1, 'fairWind', 1, null).state;
  expect(bgmFor(wind).track).toBe('fairwind');
  const fog = manualEvent(at('event1'), 1, 'fog', 1, null).state;
  expect(bgmFor(fog).track).toBe('roulette');
});

test('노래 퀴즈: 문제·정답 공개 중에만 BGM 정지, 규칙·끝·확정 뒤에는 항해 곡', () => {
  const s = at('voyage3');
  const g = (step: string) => ({ ...s, live: { ...s.live, game: { ...startGame('voyage3'), step } } });
  expect(bgmFor(g('question')).track).toBeNull();
  expect(bgmFor(g('reveal')).track).toBeNull();
  expect(bgmFor(g('ready')).track).toBe('siren');
  expect(bgmFor(g('done')).track).toBe('siren');
  expect(bgmFor(at('voyage3')).track).toBe('siren');
  const confirmed = g('reveal');
  expect(bgmFor({ ...confirmed, games: { ...confirmed.games, voyage3: { scores: {}, confirmed: true } } }).track).toBe('siren');
});

test('OX: 문제 진행 중(정답 공개·패자부활 포함) 폭풍 50%, 규칙·끝은 100%', () => {
  const s = at('voyage4');
  const g = (step: string, revival = false) => ({ ...s, live: { ...s.live, game: { ...startGame('voyage4'), step, revival } } });
  expect(bgmFor(g('question'))).toEqual({ track: 'storm', volume: 0.5 });
  expect(bgmFor(g('reveal'))).toEqual({ track: 'storm', volume: 0.5 });
  expect(bgmFor(g('question', true))).toEqual({ track: 'storm', volume: 0.5 });
  expect(bgmFor(g('ready'))).toEqual({ track: 'storm', volume: 1 });
  expect(bgmFor(g('done'))).toEqual({ track: 'storm', volume: 1 });
});

test('이벤트 결과 연출 중에는 결과 곡을 숨기고 룰렛 곡 유지 (결과가 음악으로 먼저 드러나지 않게)', () => {
  const storm = manualEvent(at('event1'), 1, 'poseidon', 1, null).state;
  expect(bgmFor(storm, true).track).toBe('roulette');
  expect(bgmFor(storm, false).track).toBe('storm');
});

test('몸으로 말해요 중 30% (S-04)', () => {
  const s = at('voyage2');
  expect(bgmFor({ ...s, live: { ...s.live, game: startGame('voyage2') } })).toEqual({ track: 'circe', volume: 0.3 });
});

test('BGM 끄기 설정이면 정지', () => {
  const s = at('voyage1');
  expect(bgmFor({ ...s, settings: { ...s.settings, bgmOn: false } }).track).toBeNull();
});

test('섬별 곡(키클롭스·키르케·세이렌) 파일이 없으면 항해 곡으로, 나머지 곡은 그대로', () => {
  const none = () => false;
  expect(withFallback('cyclops', none)).toBe('sailing');
  expect(withFallback('circe', none)).toBe('sailing');
  expect(withFallback('siren', none)).toBe('sailing');
  expect(withFallback('cyclops', (t) => t === 'cyclops')).toBe('cyclops');
  expect(withFallback('storm', none)).toBe('storm');
  expect(withFallback(null, none)).toBeNull();
});
