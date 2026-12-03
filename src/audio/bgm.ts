// 단계 → BGM 슬롯 매핑 (S-01, S-03, S-04). 순수 함수
import { slotResult } from '../state/actions';
import { slotOf } from '../state/phases';
import type { AppState } from '../state/types';

/** BGM 슬롯 7개 (필수). 파일은 public/assets/bgm/<이름>.mp3 */
export const BGM_TRACKS = ['lobby', 'opening', 'sailing', 'roulette', 'storm', 'fairwind', 'return'] as const;
/**
 * 선택 곡: 섬별 게임 곡(D63, 키클롭스 섬·키르케 섬·세이렌 바위)과 다음 세션 홍보 캐럴(christmas).
 * 파일이 없으면 항해 곡(sailing). 해협(OX)은 폭풍 곡
 */
export const ISLAND_TRACKS = ['cyclops', 'circe', 'siren', 'christmas'] as const;
export type BgmTrack = (typeof BGM_TRACKS)[number] | (typeof ISLAND_TRACKS)[number];

export const BGM_LABEL: Record<BgmTrack, string> = {
  lobby: '대기 화면',
  opening: '출항 테마',
  sailing: '항해',
  roulette: '이벤트 룰렛',
  storm: '폭풍',
  fairwind: '순풍',
  return: '귀환',
  cyclops: '키클롭스 섬 (선택)',
  circe: '키르케 섬 (선택)',
  siren: '세이렌 바위 (선택)',
  christmas: '다음 세션 안내 캐럴 (선택)',
};

/** 섬별 곡 파일이 없으면 항해 곡으로 (has: 그 곡 파일이 있는지) */
export function withFallback(track: BgmTrack | null, has: (t: BgmTrack) => boolean): BgmTrack | null {
  return track && (ISLAND_TRACKS as readonly string[]).includes(track) && !has(track) ? 'sailing' : track;
}

/** 게임이 문제를 진행 중인지 (규칙 안내 ready·끝 done이 아니고 결과 확정 전) */
const playing = (s: AppState, v: 'voyage3' | 'voyage4') => {
  const g = s.live.game;
  return g?.voyage === v && (g.step === 'question' || g.step === 'reveal') && !s.games[v].confirmed;
};

/**
 * 지금 틀어야 할 곡과 볼륨 배율 (1 = 설정 볼륨 그대로).
 * hideEventResult: 이벤트 추첨 연출이 아직 도는 중이면 true. 결과 곡(폭풍·순풍)이 두루마리보다 먼저 결과를 드러내지 않게 룰렛 곡을 유지한다
 */
export function bgmFor(s: AppState, hideEventResult = false): { track: BgmTrack | null; volume: number } {
  const p = s.phase;
  if (!s.settings.bgmOn) return { track: null, volume: 1 };
  // 행사 시작 전 대기 화면 (D35)
  if (p === 'setup') return { track: 'lobby', volume: 1 };

  const slot = slotOf(p);
  if (slot) {
    const e = hideEventResult ? null : slotResult(s, slot)?.eventId;
    if (e === 'poseidon' || e === 'pirates') return { track: 'storm', volume: 1 };
    if (e === 'fairWind' || e === 'athena' || e === 'treasure') return { track: 'fairwind', volume: 1 };
    return { track: 'roulette', volume: 1 };
  }

  switch (p) {
    case 'boarding':
    case 'departure':
      return { track: 'opening', volume: 1 };
    case 'voyage1':
      return { track: 'cyclops', volume: 1 };
    case 'voyage3':
      // 노래를 들려주는 동안(문제·정답 공개)만 BGM 정지. 규칙 안내·게임 끝·결과 발표에는 세이렌 곡
      return { track: playing(s, 'voyage3') ? null : 'siren', volume: 1 };
    case 'voyage2':
      // 몸으로 말해요 진행 중 30%로 감쇠
      return { track: 'circe', volume: s.live.game?.voyage === 'voyage2' && !s.games.voyage2.confirmed ? 0.3 : 1 };
    case 'voyage4':
      // OX 문제를 읽고 자리를 옮기는 동안 50%로 낮춘다 (패자부활 문제도 question 단계)
      return { track: 'storm', volume: playing(s, 'voyage4') ? 0.5 : 1 };
    case 'arrival':
    case 'end':
      return { track: 'return', volume: 1 };
    case 'promo':
      return { track: 'christmas', volume: 1 };
    default:
      return { track: 'sailing', volume: 1 };
  }
}
