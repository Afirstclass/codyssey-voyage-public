// 랜덤 이벤트 규칙: 슬롯 제약, 이벤트·팀 추첨, 금화 효과 (순수 함수)
import type { Delta, Ledger } from './ledger';
import type { TeamId } from './payout';

export const EVENT_IDS = ['fairWind', 'poseidon', 'pirates', 'treasure', 'crewSwap', 'calypso', 'athena', 'fog'] as const;
export type EventId = (typeof EVENT_IDS)[number];

export const EVENT_NAMES: Record<EventId, string> = {
  // 오디세이아 원전 속 이야기로 이름을 바꿈 (D47). 효과는 그대로
  fairWind: '아이올로스의 바람 자루',
  poseidon: '포세이돈의 분노',
  pirates: '키코네스족의 약탈',
  treasure: '파이아케스의 연회',
  crewSwap: '헤르메스의 장난',
  calypso: '칼립소의 거래',
  athena: '아테나의 가호',
  fog: '로토스의 망각',
};

/** 상대 팀이 필요한 이벤트 (해적 피해 팀, 교환 상대) */
export const NEEDS_OTHER_TEAM: ReadonlySet<EventId> = new Set(['pirates', 'crewSwap', 'calypso']);

export const SLOT_COUNT = 8;

/** [0, 1) 난수 함수. 실제 앱은 Math.random, 테스트는 시드 난수 */
export type Rng = () => number;

/**
 * 슬롯 제약: 아테나는 시작 슬롯(홀수)만.
 * 후반에 나와야 재미있는 이벤트는 자리를 고정한다 (D37): 칼립소는 7번(항해4 시작, 역전 기회), 해적은 5·6번(항해3).
 * 선원 맞바꾸기(헤르메스)·금화 −2(포세이돈)도 서로 친해지고 점수가 쌓인 뒤인 5번 슬롯(항해3)부터 (D62).
 * 그래서 1~4번 슬롯에는 순풍·장기자랑·아테나·로토스만, 5~8번에는 해적·헤르메스·포세이돈·칼립소만 나온다
 */
export function isAllowedInSlot(e: EventId, slot: number): boolean {
  if (e === 'calypso') return slot === 7;
  if (e === 'pirates') return slot === 5 || slot === 6;
  if (e === 'crewSwap' || e === 'poseidon') return slot >= 5;
  if (e === 'athena') return slot % 2 === 1;
  return true;
}

/** 남은 이벤트로 남은 슬롯들을 (중복 없이) 모두 채울 수 있는지. 최대 8개라 완전 탐색 */
function canFill(events: EventId[], slots: number[]): boolean {
  if (slots.length === 0) return true;
  const [slot, ...rest] = slots;
  return events.some((e, i) => isAllowedInSlot(e, slot) && canFill(events.filter((_, j) => j !== i), rest));
}

const pick = <T>(xs: T[], rng: Rng): T => xs[Math.floor(rng() * xs.length)];

/**
 * slot에 넣을 이벤트를 무작위로 뽑는다. 이미 나온 이벤트는 제외하고,
 * 뒤 슬롯을 채울 수 없게 만드는 선택은 피한다. 넣을 수 있는 게 없으면 null.
 */
export function pickEvent(slot: number, used: readonly EventId[], rng: Rng): EventId | null {
  const remaining = EVENT_IDS.filter((e) => !used.includes(e));
  const allowed = remaining.filter((e) => isAllowedInSlot(e, slot));
  if (allowed.length === 0) return null;

  const laterSlots = Array.from({ length: SLOT_COUNT - slot }, (_, i) => slot + 1 + i);
  const safe = allowed.filter((e) => canFill(remaining.filter((x) => x !== e), laterSlots));
  // 건너뛰기 등으로 남은 슬롯을 다 못 채우는 상황이면 제약만 지키고 뽑는다
  return pick(safe.length > 0 ? safe : allowed, rng);
}

/** 이벤트 대상 팀: 직전 대상 팀 제외 (후보가 그 팀뿐이면 그 팀) */
export function pickTeam(activeIds: TeamId[], lastTeamId: TeamId | null, rng: Rng): TeamId {
  const candidates = activeIds.filter((id) => id !== lastTeamId);
  return pick(candidates.length > 0 ? candidates : activeIds, rng);
}

/** 상대 팀: 대상 팀 자신 제외 */
export function pickOtherTeam(activeIds: TeamId[], teamId: TeamId, rng: Rng): TeamId {
  return pick(activeIds.filter((id) => id !== teamId), rng);
}

export interface EventTarget {
  teamId: TeamId;
  /** 해적 피해 팀 / 선원 교환·칼립소 상대 팀 */
  otherId?: TeamId;
  /** 보물섬 미션 성공 여부 */
  success?: boolean;
}

/**
 * 이벤트 금화 효과 적용. 가산은 예비금 한도까지, 감점은 예비금으로 회수.
 * 아테나의 가호도 이벤트 때 바로 +2 (D69. 예전에는 구간 결과 확정 때 붙었다).
 */
export function applyEvent(l: Ledger, e: EventId, t: EventTarget): { ledger: Ledger; delta: Delta } {
  const coins = { ...l.coins };
  let reserve = l.reserve;
  const delta: Delta = {};
  const move = (id: TeamId, n: number) => {
    if (n === 0) return;
    coins[id] += n;
    delta[id] = (delta[id] ?? 0) + n;
  };

  switch (e) {
    case 'fairWind':
    case 'athena':
    case 'treasure': {
      if (e === 'treasure' && !t.success) break;
      const gain = Math.max(0, Math.min({ fairWind: 3, athena: 2, treasure: 4 }[e], reserve));
      move(t.teamId, gain);
      reserve -= gain;
      break;
    }
    case 'poseidon': {
      // 팀 금화는 마이너스가 될 수 있다 (D41)
      move(t.teamId, -2);
      reserve += 2;
      break;
    }
    case 'pirates': {
      // 빼앗기는 팀은 마이너스가 될 수 있다 (D41)
      move(t.otherId!, -2);
      move(t.teamId, 2);
      break;
    }
    case 'calypso': {
      const a = coins[t.teamId];
      const b = coins[t.otherId!];
      move(t.teamId, b - a);
      move(t.otherId!, a - b);
      break;
    }
    // crewSwap, fog: 금화 변동 없음
  }
  return { ledger: { ...l, coins, reserve }, delta };
}
