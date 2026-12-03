// 게임 4종 공통 규칙 (순수 함수)
import type { Rng } from '../engine/events';
import type { VoyageId } from '../engine/ledger';
import type { TeamId } from '../engine/payout';
import type { AppState } from '../state/types';
import { newTimer, type Timer } from '../state/timer';

/** 진행 중 게임의 화면 상태. 스크린 창이 이것을 보고 그린다 */
export interface LiveGame {
  voyage: VoyageId;
  /** 문제 번호(0부터). 몸으로 말해요는 진행한 팀 수 */
  index: number;
  /** 게임별 단계 (ready, question, reveal, done, 몸으로 말해요의 pick·turn) */
  step: string;
  timer: Timer | null;
  /** 문제별 정답 팀 (노래) */
  marks: Record<number, TeamId[]>;
  /** 확대 사진: 지금 단계 (0 어려움, 1 보통, 2 쉬움) */
  stage: number;
  /** 확대 사진: 문제 번호 → 맞힌 팀 → 맞힌 단계 */
  zoomMarks: Record<number, Record<TeamId, number>>;
  /** 노래 퀴즈: 마지막으로 들려준 길이(초)와 시각. 스크린이 '0.3초'와 재생 중 표시를 그린다 */
  clip?: { sec: number; at: number } | null;
  // 몸으로 말해요
  teamId: TeamId | null;
  word: string | null;
  usedWords: string[];
  /** 분야 선착순 (D54): 분야 → 고른 팀. 지금 차례 팀이 고른 분야 */
  picks: Record<string, TeamId>;
  category: string | null;
  passes: Record<TeamId, number>;
  /** 직전 판정 표시 (맞힘·패스·무효) */
  flash: { kind: 'correct' | 'pass' | 'invalid'; at: number } | null;
  /** 다음 팀 솥 추첨 (D69, step 'draw'): 후보 팀(아직 안 한 팀)과 추첨 시작 시각. 당첨 팀은 teamId */
  draw?: { ids: TeamId[]; at: number } | null;
  // OX
  revivalUsed: boolean;
  /** 패자부활 문제를 보여주는 중 */
  revival: boolean;
}

export function startGame(voyage: VoyageId): LiveGame {
  return {
    voyage,
    index: 0,
    step: 'ready',
    timer: null,
    marks: {},
    stage: 0,
    zoomMarks: {},
    teamId: null,
    word: null,
    usedWords: [],
    picks: {},
    category: null,
    passes: {},
    flash: null,
    revivalUsed: false,
    revival: false,
  };
}

/** 게임별 문제 수: 확대 사진 8(축소 6), 노래 11, OX 12(축소 8). 등록된 문제 수를 넘지 않음 */
export function questionCount(s: AppState, v: VoyageId): number {
  const c = s.settings.counts;
  if (v === 'voyage1') return Math.min(c.zoom, s.questions.zoom.length);
  if (v === 'voyage3') return Math.min(c.song, s.questions.song.length);
  if (v === 'voyage4') return Math.min(c.ox, s.questions.ox.length);
  return 0;
}

export type ZoomFocus = NonNullable<AppState['questions']['zoom'][number]['focus']>;

/** 확대 위치를 따로 정하지 않은 문제: 중앙 4배 */
export const DEFAULT_ZOOM_FOCUS: ZoomFocus = { x: 0.5, y: 0.5, scale: 4 };

/**
 * 스크린에 보이는 영역(사진 틀 기준 0~1). 스크린은 transform-origin을 (x, y)에 두고 scale배 확대하므로
 * (x, y) 지점은 제자리에 있고, 보이는 폭은 1/scale, 왼쪽 끝은 x − x/scale
 */
export function zoomBox(f: ZoomFocus): { left: number; top: number; size: number } {
  return { left: f.x - f.x / f.scale, top: f.y - f.y / f.scale, size: 1 / f.scale };
}

/** 확대 사진 단계별 배점: 어려움 3 · 보통 2 · 쉬움 1 */
export const ZOOM_POINTS = [3, 2, 1] as const;
export const ZOOM_STAGE_NAMES = ['어려움', '보통', '쉬움'] as const;

/**
 * 문제의 세 단계 위치. 안 정한 단계는 어려움 위치에서 배율만 줄여 채운다
 * (보통 ≈ 어려움의 0.55배, 쉬움 ≈ 0.3배, 최소 1배 = 원본)
 */
export function zoomStages(q: AppState['questions']['zoom'][number]): [ZoomFocus, ZoomFocus, ZoomFocus] {
  const hard = q.focus ?? DEFAULT_ZOOM_FOCUS;
  const shrink = (k: number): ZoomFocus => ({ x: hard.x, y: hard.y, scale: Math.max(1, Math.round(hard.scale * k * 10) / 10) });
  return [hard, q.focus2 ?? shrink(0.55), q.focus3 ?? shrink(0.3)];
}

/** 정답 팀 누르기: 안 맞힌 팀이면 지금 단계로 기록, 이미 맞힌 팀이면 해제 (잘못 누른 것 바로잡기) */
export function toggleZoomMark(marks: LiveGame['zoomMarks'], index: number, team: TeamId, stage: number): LiveGame['zoomMarks'] {
  const cur = { ...(marks[index] ?? {}) };
  if (team in cur) delete cur[team];
  else cur[team] = stage;
  return { ...marks, [index]: cur };
}

/** 팀별 확대 사진 점수 = 맞힌 단계 배점의 합 */
export function zoomScores(marks: LiveGame['zoomMarks'], teamIds: TeamId[]): Record<TeamId, number> {
  const score = Object.fromEntries(teamIds.map((id) => [id, 0])) as Record<TeamId, number>;
  for (const q of Object.values(marks)) for (const [id, st] of Object.entries(q)) if (Number(id) in score) score[Number(id)] += ZOOM_POINTS[st];
  return score;
}

/** 대시보드 줄: 점수 높은 순, 동점은 같은 순위(1, 2, 2, 4) */
export function boardRows(scores: Record<TeamId, number>, teamIds: TeamId[]): { id: TeamId; score: number; rank: number }[] {
  const rows = teamIds.map((id) => ({ id, score: scores[id] ?? 0 })).sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, rank: rows.findIndex((x) => x.score === r.score) + 1 }));
}

export function scoresFromMarks(marks: Record<number, TeamId[]>, teamIds: TeamId[]): Record<TeamId, number> {
  const all = Object.values(marks).flat();
  return Object.fromEntries(teamIds.map((id) => [id, all.filter((x) => x === id).length]));
}

type CharadesItem = AppState['questions']['charades'][number];

/** 제시어 목록에 나오는 분야 (처음 나온 순서) */
/** 몸으로 말해요가 끝났는지: 참가 중인 팀이 모두 차례를 마쳤다 (해체 팀 점수는 세지 않음) */
export const charadesDone = (s: AppState): boolean => s.teams.filter((t) => t.active).every((t) => t.id in s.games.voyage2.scores);

export const charadesCategories = (words: CharadesItem[]): string[] => [...new Set(words.map((w) => w.category))];

/**
 * 지금 고를 수 있는 분야 (D54). 아직 아무 팀도 안 고른 분야만 고를 수 있고,
 * 다 팔렸으면(팀이 분야보다 많을 때) 안 나온 단어가 남은 분야를 다시 고를 수 있다
 */
export function openCategories(words: CharadesItem[], picks: Record<string, TeamId>, used: string[]): string[] {
  const all = charadesCategories(words);
  const free = all.filter((c) => !(c in picks));
  return free.length ? free : all.filter((c) => words.some((w) => w.category === c && !used.includes(w.word)));
}

/** 아직 안 나온 제시어 중 무작위 1개 (category가 있으면 그 분야 안에서). 다 썼으면 null */
export function drawWord(words: CharadesItem[], used: string[], rng: Rng, category: string | null = null): string | null {
  const left = words.filter((w) => (category === null || w.category === category) && !used.includes(w.word));
  return left.length ? left[Math.floor(rng() * left.length)].word : null;
}

/**
 * 노래 퀴즈 듣기 길이 버튼 (초): 0.1 ~ 1.0초, 0.1초 간격 10개.
 * 문제(question) 단계에서 진행자가 원하는 길이를 골라 몇 번이든 들려준다. 단축키는 숫자 1~9, 0(=1.0초)
 */
export const SONG_CLIPS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0] as const;
/** 정답 공개 때 들려주는 하이라이트 길이 (초) */
export const SONG_HIGHLIGHT_SEC = 10;

/** 숫자 키 → 듣기 길이. '1' → 0.1초 … '9' → 0.9초, '0' → 1.0초. 숫자가 아니면 null */
export function clipForKey(key: string): number | null {
  if (!/^[0-9]$/.test(key)) return null;
  return SONG_CLIPS[(Number(key) + 9) % 10];
}

/** 예전 노래 퀴즈 단계(1초 → 생각 → 3초 → 생각)는 지금의 문제(question) 단계로 바꾼다 (저장본 호환) */
const OLD_SONG_STEPS = ['clip1', 'think1', 'clip3', 'think2'];
export function migrateSongStep(g: LiveGame, songMs: number): LiveGame {
  return g.voyage === 'voyage3' && OLD_SONG_STEPS.includes(g.step) ? { ...g, step: 'question', timer: newTimer(songMs), clip: null } : g;
}

/** 초를 화면 문구로: 45 → '45초', 120 → '2분', 90 → '1분 30초' */
export const fmtSec = (sec: number): string => (sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분${sec % 60 ? ` ${sec % 60}초` : ''}`);

/** 설정의 게임 시간(초)을 ms로 (D50) */
export const gameMs = (s: AppState, k: keyof AppState['settings']['times']): number => s.settings.times[k] * 1000;

/** 몸으로 말해요 팀당 패스 횟수 */
export const MAX_PASSES = 2;
/** OX 패자부활은 5번 문제가 끝난 뒤부터 */
export const REVIVAL_AFTER = 5;
