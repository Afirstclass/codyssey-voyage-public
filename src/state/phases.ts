// 진행 단계 메타데이터: 이름, 이벤트 슬롯·항해 구간 매핑
import type { VoyageId } from '../engine/ledger';
import { PHASES, type PhaseId } from './types';

export const PHASE_LABEL: Record<PhaseId, string> = {
  setup: '설정',
  boarding: '승선',
  departure: '출항',
  event1: '이벤트 1',
  voyage1: '항해 1 · 키클롭스',
  event2: '이벤트 2',
  event3: '이벤트 3',
  voyage2: '항해 2 · 키르케',
  event4: '이벤트 4',
  maintenance: '정비',
  event5: '이벤트 5',
  voyage3: '항해 3 · 세이렌',
  event6: '이벤트 6',
  event7: '이벤트 7',
  voyage4: '항해 4 · 스킬라와 카리브디스',
  event8: '이벤트 8',
  arrival: '정박',
  end: '종료',
  promo: '다음 세션 안내',
};

export interface VoyageInfo {
  place: string;
  game: string;
  /** 결과 입력 칸 이름 */
  scoreLabel: string;
}

export const VOYAGE_INFO: Record<VoyageId, VoyageInfo> = {
  voyage1: { place: '키클롭스 섬', game: '확대 사진 퀴즈', scoreLabel: '점수' },
  voyage2: { place: '키르케 섬', game: '몸으로 말해요', scoreLabel: '맞힌 개수' },
  voyage3: { place: '세이렌 바위', game: '노래 1초 퀴즈', scoreLabel: '정답 수' },
  voyage4: { place: '스킬라·카리브디스 해협', game: 'OX 서바이벌', scoreLabel: '생존자 수' },
};

/** 스크린에 보이는 단계 이름 (D47): 진행자 창과 달리 신화 용어를 쓴다 */
export function screenLabel(p: PhaseId): string {
  const slot = slotOf(p);
  if (slot) return `운명의 신탁 ${slot}`;
  if (p === 'maintenance') return '아이올리아 섬 정박';
  return PHASE_LABEL[p];
}

/** 이벤트 단계면 슬롯 번호(1~8), 아니면 null */
export function slotOf(p: PhaseId): number | null {
  const m = /^event(\d)$/.exec(p);
  return m ? Number(m[1]) : null;
}

/** 항해 단계와 그 앞뒤 이벤트 단계가 속한 구간 (슬롯 1·2 → 항해1 ...) */
export function voyageOf(p: PhaseId): VoyageId | null {
  const slot = slotOf(p);
  if (slot !== null) return `voyage${Math.ceil(slot / 2)}` as VoyageId;
  return p.startsWith('voyage') ? (p as VoyageId) : null;
}

export function nextPhase(p: PhaseId): PhaseId {
  return PHASES[Math.min(PHASES.indexOf(p) + 1, PHASES.length - 1)];
}
