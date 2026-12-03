// 새 행사 시작 시 초기 상태
import { newLedger, VOYAGES } from '../engine/ledger';
import { DEFAULT_PRIZE_TABLE } from '../games/prizes';
import type { AppState, Questions, Team } from './types';

/** 팀 14색 고정 팔레트 (T-03). 현장 컬러 번호 카드 순서와 맞춰야 한다 (docs/decisions.md D9) */
export const TEAM_COLORS = [
  '#E4572E', // 1 빨강
  '#F28C28', // 2 주황
  '#F2C94C', // 3 노랑
  '#8BC34A', // 4 연두
  '#2E9E5B', // 5 초록
  '#1FB5AD', // 6 청록
  '#5BC0EB', // 7 하늘
  '#3366CC', // 8 파랑
  '#8E5CC9', // 9 보라
  '#E86FB0', // 10 분홍
  '#9C6B3F', // 11 갈색
  '#E8E8E8', // 12 흰색
  '#9B1B4A', // 13 자주
  '#8C939D', // 14 회색
];

export const MIN_TEAMS = 2;
// 80명 안팎·팀당 6명(상품 수량 고정) → 최대 14팀 (D67)
export const MAX_TEAMS = 14;
export const DEFAULT_TEAMS = 14;
export const DEFAULT_MEMBERS = 6;

export function makeTeams(n: number): Team[] {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `${i + 1}호선`,
    color: TEAM_COLORS[i],
    members: DEFAULT_MEMBERS,
    active: true,
  }));
}

export const EMPTY_QUESTIONS: Questions = { zoom: [], song: [], charades: [], ox: [], oxRevival: [] };

export function createInitialState(teamCount = DEFAULT_TEAMS, questions: Questions = EMPTY_QUESTIONS): AppState {
  const teams = makeTeams(teamCount);
  return {
    version: 1,
    phase: 'setup',
    teams,
    ledger: newLedger(teams.map((t) => t.id)),
    payoutOverrides: {},
    events: { slots: [], lastTeamId: null, athenaTeamId: null, pending: null },
    games: Object.fromEntries(VOYAGES.map((v) => [v, { scores: {}, confirmed: false }])) as AppState['games'],
    stats: { oxSurvivors: {}, charades: {} },
    questions: structuredClone(questions),
    settings: {
      bgmOn: true,
      bgmVolume: 0.7,
      singleScreen: false,
      times: { mission: 120, zoom: 20, charades: 90, song: 15, ox: 10, treasure: 30, break: 300, naming: 180 },
      counts: { zoom: 8, song: 11, ox: 12 },
      sessionMin: 120,
      prizeTable: DEFAULT_PRIZE_TABLE,
      mission: { text: '다른 배 선원들에게 자기소개할 선원, 선착순 3명!', count: 3, reward: 1 },
    },
    log: [],
    lastDelta: {},
    scripts: {},
    startedAt: null,
    live: { game: null, eventTimer: null, opening: null, logbook: false },
  };
}
