import { describe, expect, test } from 'vitest';
import { formatQuestions, parseQuestions } from '../../src/state/questions';
import { normalizeState } from '../../src/state/backup';
import { createInitialState } from '../../src/state/initial';

describe('문제 편집 텍스트 형식', () => {
  test('확대 사진: 경로 | 정답 | x,y,배율(선택)', () => {
    const r = parseQuestions('zoom', 'assets/zoom/01.jpg | GitHub\nassets/zoom/02.jpg | 파이썬 | 0.3,0.7,5\n\n');
    expect(r).toEqual([
      { image: 'assets/zoom/01.jpg', answer: 'GitHub' },
      { image: 'assets/zoom/02.jpg', answer: '파이썬', focus: { x: 0.3, y: 0.7, scale: 5 } },
    ]);
  });

  test('노래: 경로 | 시작초 | 하이라이트초 | 곡명', () => {
    expect(parseQuestions('song', 'assets/song/01.mp3 | 42 | 60.5 | 곡명')).toEqual([{ audio: 'assets/song/01.mp3', start: 42, highlight: 60.5, answer: '곡명' }]);
  });

  test('노래: 5번째 칸은 정답 화면 이미지(선택). 편집 텍스트로 오가도 유지', () => {
    const list = [
      { audio: 'a.mp3', start: 1, highlight: 2, answer: '곡', image: 'assets/song/01.jpg' },
      { audio: 'b.mp3', start: 0, highlight: 3, answer: '곡2' },
    ];
    expect(parseQuestions('song', formatQuestions('song', list))).toEqual(list);
  });

  test('제시어: 분야 | 제시어, 분야가 없으면 기타 (D54)', () => {
    expect(parseQuestions('charades', '동물 | 코끼리\n 펭귄 \n\n스포츠|볼링')).toEqual([
      { category: '동물', word: '코끼리' },
      { category: '기타', word: '펭귄' },
      { category: '스포츠', word: '볼링' },
    ]);
    const list = [{ category: '악기', word: '드럼' }];
    expect(parseQuestions('charades', formatQuestions('charades', list))).toEqual(list);
  });

  test('OX: 정답 | 문제 | 해설(선택)', () => {
    expect(parseQuestions('ox', 'O | 최초의 버그는 나방 | 1947년\nx | HTML은 프로그래밍 언어')).toEqual([
      { text: '최초의 버그는 나방', answer: 'O', note: '1947년' },
      { text: 'HTML은 프로그래밍 언어', answer: 'X' },
    ]);
  });

  test('형식이 틀리면 몇 번째 줄인지 알려준다', () => {
    expect(() => parseQuestions('ox', 'O | 맞는 줄\n세모 | 틀린 줄')).toThrow(/2번째 줄/);
    expect(() => parseQuestions('song', 'a.mp3 | 시작 | 1 | 곡')).toThrow(/1번째 줄/);
  });

  test('format → parse 하면 원래대로', () => {
    const zoom = [{ image: 'a.png', answer: 'A', focus: { x: 0.5, y: 0.25, scale: 3 } }];
    expect(parseQuestions('zoom', formatQuestions('zoom', zoom))).toEqual(zoom);
    const ox = [{ text: '문제', answer: 'X' as const, note: '해설' }];
    expect(parseQuestions('oxRevival', formatQuestions('oxRevival', ox))).toEqual(ox);
  });
});

test('예전 저장 상태에 없는 항목은 기본값으로 채운다', () => {
  const old = createInitialState() as unknown as Record<string, unknown>;
  delete old.live;
  delete (old.questions as Record<string, unknown>).oxRevival;
  const s = normalizeState(old as never);
  expect(s.live).toEqual({ game: null, eventTimer: null, opening: null, logbook: false });
  expect(s.questions.oxRevival).toEqual([]);
});

test('예전 저장 상태의 제시어(글자만)는 기타 분야로 바꾼다 (D54)', () => {
  const old = createInitialState() as unknown as { questions: Record<string, unknown> };
  old.questions = { ...old.questions, charades: ['배', '노 젓기'] };
  expect(normalizeState(old as never).questions.charades).toEqual([
    { category: '기타', word: '배' },
    { category: '기타', word: '노 젓기' },
  ]);
});

test('예전 저장 상태의 설정에 게임 시간·문제 수·행사 시간이 없으면 기본값 (D50)', () => {
  const old = createInitialState() as unknown as { settings: Record<string, unknown> };
  old.settings = { bgmOn: true, bgmVolume: 0.5, shortMode: true, rehearsal: false, singleScreen: false };
  const s = normalizeState(old as never);
  expect(s.settings.bgmVolume).toBe(0.5);
  expect(s.settings.times.charades).toBe(90);
  expect(s.settings.times.naming).toBe(180);
  expect(s.settings.counts).toEqual({ zoom: 8, song: 11, ox: 12 });
  expect(s.settings.sessionMin).toBe(120);
});

test('저장된 문제의 확대 사진 8번 예전 경로(png)는 webp로 바꿔 불러온다', () => {
  const s = createInitialState();
  s.questions.zoom = [{ image: 'assets/zoom/08.png', answer: 'A' }, { image: 'assets/zoom/01.webp', answer: 'B' }];
  expect(normalizeState(s).questions.zoom.map((q) => q.image)).toEqual(['assets/zoom/08.webp', 'assets/zoom/01.webp']);
});

test('기본 제시어: 14분야 × 20개, 같은 제시어 없음 (D67, 14팀이 분야 하나씩)', async () => {
  const { charades } = (await import('../../public/data/questions.json')).default as { charades: { category: string; word: string }[] };
  const per = new Map<string, number>();
  for (const w of charades) per.set(w.category, (per.get(w.category) ?? 0) + 1);
  expect(per.size).toBe(14);
  expect([...per.values()].every((n) => n === 20)).toBe(true);
  expect(new Set(charades.map((w) => w.word)).size).toBe(charades.length);
});
