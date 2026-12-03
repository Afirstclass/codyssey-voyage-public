// 진행자 대본: 진행 탭 맨 위에 지금 장면의 멘트를 보여 준다 (진행자 창에만, 스크린에는 안 나감).
// 기본 대본은 짧게, 꼭 필요한 말만. 설정 탭에서 장면별로 고칠 수 있고 고친 문구는 state.scripts에 저장된다
import { openingCut, OPENING_CUTS } from '../state/opening';
import { slotOf, voyageOf } from '../state/phases';
import { slotResult } from '../state/actions';
import { commonItems, parsePrizeTable, specialItems } from '../games/prizes';
import type { AppState } from '../state/types';

/**
 * 장면 키 · 설정 탭에 보일 이름 · 기본 대본 (진행 순서대로).
 * '!'로 시작하는 줄은 박수·함성 유도 줄: 진행 탭에서 금색 '▶' 줄로 따로 보인다 (scriptLines)
 */
export const SCRIPT_SCENES: { key: string; label: string; text: string }[] = [
  { key: 'setup', label: '설정', text: '점검하기로 파일·스크린 연결 확인, 소리 확인. 준비되면 Space로 승선 시작.' },
  { key: 'boarding:0', label: '승선 · 명단', text: '코디세이 올인원 네이티브 과정 마리너 여러분, 반갑습니다!\n오늘 두 시간 동안은 마리너가 아니라 한 배를 탄 선원이에요.\n!자, 환영의 박수 크게 한번 시작할게요!\n먼저 우리 배 이름부터 정해 볼까요?' },
  { key: 'boarding:1', label: '승선 · 세계관', text: '트로이 전쟁이 끝났어요. 이제 고향 이타카로 돌아갈 시간!\n드라크마를 가장 많이 모은 배가 제일 먼저 도착합니다. 어느 배일까요?' },
  { key: 'boarding:2', label: '승선 · 항해 규칙', text: '섬 네 곳에서 게임을 하고, 순위대로 드라크마를 받아요.\n그런데! 항해 시작과 끝마다 신들이 장난을 칩니다. 끝까지 방심 금지예요!' },
  { key: 'boarding:3', label: '승선 · 항로 지도', text: '항로 보여 드릴게요.\n키클롭스 섬 → 키르케 섬 → 세이렌 바위 → 스킬라와 카리브디스 해협.\n쉽지 않은 길이죠? 그래서 재밌습니다!' },
  { key: 'boarding', label: '승선 · 명화 컷신', text: '자, 이제 진짜 출항입니다!\n!준비된 배는 함성 한번! 에이~ 이것밖에 안 돼요? 한 번 더!' },
  { key: 'departure', label: '출항', text: '닻을 올려라! 귀향의 항해를 시작합니다.\n!제가 "하나, 둘, 셋" 하면 다 같이 "출항!" 외쳐 주세요!' },
  { key: 'event:draw', label: '이벤트 · 추첨', text: '잠깐! 신들이 운명의 배를 고르고 있어요.\n좋은 일일까요, 나쁜 일일까요?\n!다 같이 발 구르기! 두구두구두구~' },
  { key: 'event:treasure', label: '이벤트 · 장기자랑', text: '대표 선원 한 분, 앞으로 나와 주세요! 성공하면 드라크마 4개!\n!용기 낸 대표에게 응원의 박수 부탁드려요!' },
  { key: 'event:result', label: '이벤트 · 결과', text: '운명이 정해졌습니다!\n!좋은 일엔 축하 박수, 나쁜 일엔 토닥토닥 위로의 박수!' },
  { key: 'voyage1:ready', label: '키클롭스 · 규칙', text: '첫 번째 섬, 키클롭스 섬에 도착했습니다!\n확대한 사진만 보고 뭔지 맞혀 주세요. 빨리 맞힐수록 3점 · 2점 · 1점!\n!자신 있는 배, 함성 들어 볼게요!' },
  { key: 'voyage1:question', label: '키클롭스 · 문제', text: '이건 과연 뭘까요~? 답을 화이트보드에 써서 번쩍 들어 주세요!' },
  { key: 'voyage1:reveal', label: '키클롭스 · 정답', text: '정답 공개합니다!\n!맞힌 배에게 큰 박수! 아쉬운 배도 다음 문제 있어요!' },
  { key: 'voyage1:done', label: '키클롭스 · 끝', text: '키클롭스 섬 통과! 생각보다 어려웠죠? 결과 집계할게요.\n!다들 눈 빠지게 보느라 수고했어요, 박수!' },
  { key: 'voyage2:ready', label: '키르케 · 규칙', text: '키르케 섬입니다! 한 분이 몸으로 설명하고 팀원들이 맞혀요. 말하면 반칙!\n팀당 1분 30초, 패스는 2번까지.\n!부끄러움은 잠깐, 추억은 영원! 함성 한번!' },
  { key: 'voyage2:next', label: '키르케 · 다음 팀', text: '다음 배, 앞으로 나와 주세요!\n!나오는 팀에게 응원의 박수!' },
  { key: 'voyage2:pick', label: '키르케 · 분야 고르기', text: '분야를 골라 주세요. 먼저 고르는 팀이 임자예요!' },
  { key: 'voyage2:turn', label: '키르케 · 진행', text: '준비~ 시작!' },
  { key: 'voyage2:done', label: '키르케 · 끝', text: '모든 배가 키르케 섬을 지났습니다! 결과 집계할게요.\n!몸 바쳐 열연한 모든 팀에게 박수!' },
  { key: 'voyage3:ready', label: '세이렌 · 규칙', text: '세이렌 바위입니다! 노래 앞부분을 아주~ 짧게 들려 드려요.\n제목을 맞혀 주세요. 세이렌의 노래에 홀리면 안 됩니다!\n!귀 열 준비 됐으면 함성!' },
  { key: 'voyage3:question', label: '세이렌 · 문제', text: '쉿! 귀 쫑긋 세우고 잘 들어 보세요. 상의 시간 드릴게요.' },
  { key: 'voyage3:reveal', label: '세이렌 · 정답', text: '정답 공개! 하이라이트 같이 들어 볼까요?\n!맞힌 팀에게 박수! 따라 불러도 됩니다!' },
  { key: 'voyage3:done', label: '세이렌 · 끝', text: '세이렌의 노래를 이겨 냈습니다! 결과 집계할게요.' },
  { key: 'voyage4:ready', label: '스킬라 · 규칙', text: '드디어 마지막 해협! O는 왼쪽, X는 오른쪽이에요.\n틀리면 탈락, 끝까지 살아남은 선원이 많은 팀이 이깁니다.\n!살아남을 자신 있으면 함성!' },
  { key: 'voyage4:question', label: '스킬라 · 문제', text: 'O일까요, X일까요? 고민은 짧게, 자리는 빠르게!' },
  { key: 'voyage4:reveal', label: '스킬라 · 정답', text: '정답 공개! 틀린 분은 아쉽지만 자리로 돌아가 주세요.\n!살아남은 선원들에게 박수!' },
  { key: 'voyage4:revival', label: '스킬라 · 패자부활', text: '여기서 패자부활 문제! 탈락한 분들, 맞히면 다시 돌아옵니다.\n!탈락한 선원들, 마지막 기회! 함성 크게!' },
  { key: 'voyage4:done', label: '스킬라 · 끝', text: '해협 통과! 팀별 생존자 수 세어 볼게요.\n!끝까지 버틴 선원들에게 박수!' },
  { key: 'confirmed', label: '결과 확정 뒤', text: '결과 확정! 자, 두근두근 순위 공개 들어갑니다.' },
  { key: 'reveal', label: '결과 발표', text: '순위를 공개합니다! 꼴찌부터 갈게요~\n!1등 배가 나오면 큰 박수와 함성!' },
  { key: 'maintenance', label: '정비 (쉬는 시간)', text: '잠시 쉬어 갈게요! 물도 드시고, 옆 배 선원들과 인사도 나눠 보세요.' },
  { key: 'mission', label: '선원 교류 미션', text: '쉬는 시간 끝! 선원 교류 미션입니다.\n다른 배 선원들 앞에서 자기소개할 분, 선착순 세 분! 나온 배에는 드라크마를 드려요.\n!용기 내 나온 선원에게 큰 박수!' },
  { key: 'arrival', label: '정박', text: '드디어 이타카에 도착했습니다! 최종 순위 발표할게요.\n!무사히 돌아온 우리 모두에게 큰 함성!' },
  { key: 'end', label: '종료 · 상품 증정', text: '자, 기다리던 상품 시간! 1등 {상품1}, 2등 {상품2}, 3등 {상품3}.\n!수상한 배에게 큰 박수와 함성!\n참가한 모든 배에게는 {참가상}!\n긴 항해 함께해 주셔서 감사합니다.\n!서로에게 수고했다고 박수!' },
  { key: 'promo', label: '다음 세션 안내 (QR)', text: '마지막으로 다음 세션 소식 하나 드릴게요.\n화면의 QR을 휴대폰 카메라로 비추면 나만의 겨울 공간이 열려요.\n마음 나누고 싶은 사람에게 링크 보내고 방명록 받아 보세요.\n조심히 들어가세요, 메리 크리스마스!' },
];

/** 대본을 줄로 나눈다. '!'로 시작하는 줄은 박수·함성 유도 줄 (앞뒤 공백·빈 줄은 무시) */
export function scriptLines(text: string): { cue: boolean; text: string }[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (l.startsWith('!') ? { cue: true, text: l.slice(1).trim() } : { cue: false, text: l }));
}

const DEFAULTS = new Map(SCRIPT_SCENES.map((x) => [x.key, x]));

/** 지금 장면의 대본 키 */
export function scriptKey(s: AppState): string {
  if (s.live.reveal) return 'reveal';
  if (s.phase === 'boarding') {
    const c = openingCut(s.live.opening);
    return c < OPENING_CUTS ? `boarding:${c}` : 'boarding';
  }
  const slot = slotOf(s.phase);
  if (slot) {
    const r = slotResult(s, slot);
    if (!r) return 'event:draw';
    return r.eventId === 'treasure' && r.success === null ? 'event:treasure' : 'event:result';
  }
  const v = voyageOf(s.phase);
  if (v && s.phase.startsWith('voyage')) {
    if (s.games[v].confirmed) return 'confirmed';
    const g = s.live.game;
    if (!g || g.voyage !== v) return `${v}:ready`;
    if (v === 'voyage2' && g.step === 'ready') return g.index === 0 ? 'voyage2:ready' : 'voyage2:next';
    if (v === 'voyage4' && g.revival) return 'voyage4:revival';
    return `${v}:${g.step}`;
  }
  // 정비: 쉬는 시간 → 선원 교류 미션 (D66)
  if (s.phase === 'maintenance' && s.live.mission) return 'mission';
  return s.phase;
}

/** 지금 장면의 대본: 고친 문구가 있으면 그것, 없으면 기본. 장면이 없으면 '' */
export function currentScript(s: AppState): { key: string; label: string; text: string } {
  const key = scriptKey(s);
  const d = DEFAULTS.get(key);
  return { key, label: d?.label ?? '', text: fillPrizes(s, s.scripts?.[key] ?? d?.text ?? '') };
}

/** 대본의 상품 자리({상품1}·{상품2}·{상품3}·{참가상})를 상품 풀 표(D70)의 순위별 특별 상품·공통 상품으로. 비었으면 '상품'·'작은 선물' */
function fillPrizes(s: AppState, text: string): string {
  const t = parsePrizeTable(s.settings.prizeTable ?? '');
  const rank = (n: number) => specialItems(t, n).join('·') || '상품';
  return text
    .replaceAll('{상품1}', rank(1))
    .replaceAll('{상품2}', rank(2))
    .replaceAll('{상품3}', rank(3))
    .replaceAll('{참가상}', commonItems(t).join('·') || '작은 선물');
}

/** 설정 탭에서 고친 문구 저장: 비우거나 기본과 같으면 수정본을 지워 기본으로 */
export function setScript(s: AppState, key: string, text: string): AppState {
  const scripts = { ...s.scripts };
  const t = text.trim();
  if (!t || t === DEFAULTS.get(key)?.text) delete scripts[key];
  else scripts[key] = t;
  return { ...s, scripts };
}
