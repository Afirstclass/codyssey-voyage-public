// JSON 백업 내보내기·불러오기 (L-03, L-06)
import type { Questions } from './types';
import { migrateSongStep } from '../games/logic';
import { ledgerTotal, TOTAL_COINS } from '../engine/ledger';
import { createInitialState } from './initial';
import type { AppState } from './types';

/** 이전 버전에서 저장한 상태에 새로 생긴 항목을 기본값으로 채운다 */
export function normalizeState(s: AppState): AppState {
  const base = createInitialState(s.teams.length);
  const st = s.settings ?? base.settings;
  // 설정은 한 단계 더 들어가 합친다 (예전 백업에 게임 시간·문제 수가 없어도 기본값으로)
  const settings = { ...base.settings, ...st, times: { ...base.settings.times, ...st.times }, counts: { ...base.settings.counts, ...st.counts } };
  const questions = { ...base.questions, ...s.questions };
  // 예전 제시어는 글자만 있었다 → '기타' 분야 (D54)
  questions.charades = (questions.charades as unknown[]).map((w) => (typeof w === 'string' ? { category: '기타', word: w } : (w as Questions['charades'][number])));
  // 확대 사진 8번은 9MB png를 webp(1MB)로 바꿨다. 브라우저에 저장된 예전 경로도 새 파일로
  questions.zoom = questions.zoom.map((q) => (q.image === 'assets/zoom/08.png' ? { ...q, image: 'assets/zoom/08.webp' } : q));
  const live = { ...base.live, ...s.live };
  // 예전 노래 퀴즈 단계(clip1 등)는 문제 단계로 (버튼 10개 방식)
  if (live.game) live.game = migrateSongStep(live.game, settings.times.song * 1000);
  return { ...base, ...s, settings, events: { ...base.events, ...s.events }, questions, live };
}

export function toBackupJson(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

/** 외부 파일이므로 최소한의 형식과 금화 총량을 검사한 뒤 받아들인다 */
export function parseBackup(json: string): AppState {
  let data: AppState;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('JSON 형식이 아닙니다');
  }
  if (data?.version !== 1 || !Array.isArray(data.teams) || !data.ledger?.coins || !data.ledger?.pools) {
    throw new Error('이 앱의 백업 파일이 아닙니다');
  }
  const total = ledgerTotal(data.ledger);
  if (total !== TOTAL_COINS) throw new Error(`금화 총량이 ${total}개입니다 (240이어야 함)`);
  return normalizeState(data);
}

/** 브라우저에서 백업 파일 다운로드 (파일명에 시각 포함) */
export function downloadBackup(state: AppState, label: string): void {
  const stamp = new Date().toTimeString().slice(0, 8).replaceAll(':', '');
  const url = URL.createObjectURL(new Blob([toBackupJson(state)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `codyssey-${label}-${stamp}.json` });
  a.click();
  URL.revokeObjectURL(url);
}
