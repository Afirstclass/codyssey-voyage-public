// 앱 전체 상태 타입. localStorage 저장·백업 JSON·창 간 동기화에 그대로 쓰인다.
import type { Opening } from './opening';
import type { EventId } from '../engine/events';
import type { Delta, Ledger, VoyageId } from '../engine/ledger';
import type { TeamId } from '../engine/payout';
import type { LiveGame } from '../games/logic';
import type { Reveal } from '../games/reveal';
import type { Timer } from './timer';

/** 진행 단계 (명세 3절 순서) */
export const PHASES = [
  'setup',
  'boarding',
  'departure',
  'event1',
  'voyage1',
  'event2',
  'event3',
  'voyage2',
  'event4',
  'maintenance',
  'event5',
  'voyage3',
  'event6',
  'event7',
  'voyage4',
  'event8',
  'arrival',
  'end',
  // 종료 뒤 마지막 장면: 다음 세션(겨울 우편) 홍보 QR + 캐럴. 퇴장하는 동안 띄워 둔다
  'promo',
] as const;
export type PhaseId = (typeof PHASES)[number];

export interface Team {
  id: TeamId;
  name: string;
  color: string;
  members: number;
  /** 해체되면 false (금화는 병합 팀으로 이동) */
  active: boolean;
}

export interface SlotResult {
  slot: number;
  /** null = 넣을 이벤트가 없었거나 건너뜀 */
  eventId: EventId | null;
  teamId: TeamId | null;
  otherId: TeamId | null;
  skipped: boolean;
  /** 보물섬 미션 결과 (판정 전 null) */
  success: boolean | null;
  /** 대상 팀이 실제로 받은 금화 (예비금이 모자라면 정해진 수치보다 적다). 옛 저장본엔 없음 */
  amount?: number;
}

export interface LogEntry {
  time: string;
  phase: PhaseId;
  text: string;
  delta: Delta;
}

export interface Settings {
  bgmOn: boolean;
  bgmVolume: number;
  /** 게임 시간(초) (D50): 확대 사진 상의, 몸으로 말해요 팀당, 노래 퀴즈 상의, OX 카운트다운, 장기자랑, 쉬는 시간, 팀 이름 정하기(D51) */
  times: { zoom: number; charades: number; song: number; ox: number; treasure: number; break: number; naming: number; mission: number };
  /** 게임별 문제 수 (D50). 등록된 문제 수를 넘으면 등록된 만큼만 */
  counts: { zoom: number; song: number; ox: number };
  /** 행사 길이(분). 진행자 창 '종료 예정' 계산 */
  sessionMin: number;
  /** 쉬는 시간 뒤 선원 교류 미션 (D66): 스크린 문구, 인정하는 팀 수(서로 다른 팀), 성공한 팀마다 받는 금화 */
  mission: { text: string; count: number; reward: number };
  /** 상품 풀 (D70): 시트에서 복사한 표 그대로(첫 줄 상품명, 다음 줄부터 순위별 O/-). games/prizes.ts가 읽는다 */
  prizeTable: string;
  singleScreen: boolean;
}

export type ZoomPoint = { x: number; y: number; scale: number };

export interface Questions {
  /** focus: 어려움 단계 확대 중심(0~1)과 배율(없으면 중앙 4배). focus2·focus3: 보통·쉬움 (없으면 자동, zoomStages) */
  zoom: { image: string; answer: string; focus?: ZoomPoint; focus2?: ZoomPoint; focus3?: ZoomPoint }[];
  /** image: 정답 공개 때 정답 옆에 띄우는 앨범 표지·관련 이미지 (선택, D69) */
  song: { audio: string; start: number; highlight: number; answer: string; image?: string }[];
  /** 몸으로 말해요 제시어 (D54): 분야별. 팀은 분야를 선착순으로 고른다 */
  charades: { category: string; word: string }[];
  ox: { text: string; answer: 'O' | 'X'; note?: string }[];
  /** 패자부활 OX 문제 */
  oxRevival: { text: string; answer: 'O' | 'X'; note?: string }[];
}

export interface GameRecord {
  /** 진행자가 입력 중인 점수 (확정 전에는 스크린에 노출 안 함) */
  scores: Record<TeamId, number>;
  confirmed: boolean;
}

export interface AppState {
  version: 1;
  phase: PhaseId;
  teams: Team[];
  ledger: Ledger;
  /** 설정 탭에서 수정한 지급표. 키 = `${팀 수}-${풀}` */
  payoutOverrides: Record<string, number[]>;
  events: {
    slots: SlotResult[];
    lastTeamId: TeamId | null;
    athenaTeamId: TeamId | null;
    /** 팀 추첨만 끝나고 룰렛을 기다리는 슬롯 (D33) */
    pending: { slot: number; teamId: TeamId } | null;
  };
  games: Record<VoyageId, GameRecord>;
  /** 최종 타이브레이커용 원자료 */
  stats: { oxSurvivors: Record<TeamId, number>; charades: Record<TeamId, number> };
  questions: Questions;
  settings: Settings;
  log: LogEntry[];
  /** 가장 최근 금화 변동 (스크린 순위판의 +3, −2 표시) */
  lastDelta: Delta;
  /** 진행자 대본 수정본: 장면 키(host/script.ts) → 문구. 없는 장면은 기본 대본 */
  scripts: Record<string, string>;
  /** 승선 시작 시각 (경과 시간·예상 종료 계산) */
  startedAt: number | null;
  /** 지금 스크린에 보이는 게임·이벤트 진행 상황 */
  /** eventTimer: 보물섬 30초 미션, 정비 구간에서는 쉬는 시간 5분 */
  /** opening: 승선 단계 오프닝 진행 (state/opening.ts) */
  /** reveal: 결과 발표 진행 (games/reveal.ts, D55). 옛 저장본엔 없다 */
  /** logbook: 스크린 항해 일지를 켰는지 (진행자 D 키, 모든 장면). 단계에 들어올 때 꺼지고 게임이 시작되면 켜진다 */
  /** payoutPending: 결과 발표를 닫은 뒤 배 전진·순위판 재정렬을 기다리는 구간 (D64, 진행자가 Space로 시작) */
  /** eventScrollClosed: 진행자가 이벤트 결과 두루마리를 걷은 슬롯 (D64) */
  live: {
    game: LiveGame | null;
    eventTimer: Timer | null;
    opening: Opening | null;
    reveal?: Reveal | null;
    logbook: boolean;
    payoutPending?: VoyageId | null;
    eventScrollClosed?: number | null;
    /** 정비 단계의 선원 교류 미션 (D66). 없으면 쉬는 시간 화면. teams: 인정한 팀과 실제로 받은 금화(취소 때 돌려줌) */
    mission?: { teams: { id: TeamId; amount: number }[] } | null;
    /** 상품 공개 (D70, 정박 단계): shown = 공개한 순위 묶음 수(0이면 카드판만, 묶음 수 + 1이면 공통 상품까지), at = 마지막으로 넘긴 시각(두구두구 시작) */
    prizeReveal?: { shown: number; at: number } | null;
  };
}
