// 진행자 조작을 상태 변환으로 표현한 순수 함수들 (진행자 창이 store.commit에 넘긴다)
import { applyEvent, NEEDS_OTHER_TEAM, pickEvent, pickOtherTeam, pickTeam, type EventId, type Rng } from '../engine/events';
import { adjustCoins, confirmGame, GAME_POOLS, mergeTeam, newLedger, type Delta, type VoyageId } from '../engine/ledger';
import { finalRanking } from '../engine/final';
import { revealGroups } from '../games/reveal';
import { prizeGroups } from '../games/prizes';
import { distribute, payoutTable, type Scores, type TeamId } from '../engine/payout';
import { createInitialState, MAX_TEAMS, MIN_TEAMS, makeTeams } from './initial';
import type { AppState } from './types';
import { newTimer, startTimer } from './timer';

export const activeTeams = (s: AppState) => s.teams.filter((t) => t.active);

/** 현재 순위: 금화 → OX 생존자 수 → 몸으로 말해요 맞힌 수 (X-04) */
export const standings = (s: AppState) =>
  finalRanking(
    activeTeams(s).map((t) => ({ id: t.id, coins: s.ledger.coins[t.id], oxSurvivors: s.stats.oxSurvivors[t.id] ?? 0, charades: s.stats.charades[t.id] ?? 0 })),
  );
export const teamName = (s: AppState, id: TeamId) => s.teams.find((t) => t.id === id)?.name ?? `${id}호선`;

/** 현재 활성 팀 수 기준 지급표. 설정 탭에서 수정한 표가 있으면 우선 */
export function payoutFor(s: AppState, v: VoyageId): number[] {
  const n = activeTeams(s).length;
  const pool = GAME_POOLS[v];
  return s.payoutOverrides[`${n}-${pool}`] ?? payoutTable(n, pool);
}

/** 게임 시작 전 규칙 문장 (스크린 소개 카드·진행자 창 공용).
 * 문제 수·시간은 고정 문구, 마지막 줄 금화만 현재 팀 수·지급표로 계산 */
const RULE_TEXT: Record<VoyageId, string[]> = {
  voyage1: [
    '사진의 한 부분을 어려움 → 보통 → 쉬움 순서로 보여 줍니다.',
    '단계마다 20초, 답을 화이트보드에 써서 들어 주세요. 틀려도 벌점은 없습니다.',
    '맞힌 팀이 나오면 그 단계에서 정답 공개! 어려움 3점 · 보통 2점 · 쉬움 1점, 합이 높은 팀이 높은 순위를 받습니다.',
  ],
  voyage2: [
    '한 명이 몸으로 제시어를 설명하고 나머지 팀원이 맞힙니다.',
    '팀마다 1분 30초, 분야 14개 중 먼저 고른 팀이 그 분야를 가져갑니다.',
    '패스는 팀당 2번까지 쓸 수 있습니다.',
    '맞힌 개수가 많은 팀이 높은 순위를 받습니다.',
  ],
  voyage3: ['노래 11곡의 제목을 맞힙니다.', '노래 앞부분을 0.1초부터 아주 짧게 들려주고, 팀끼리 상의할 시간을 줍니다.', '정답을 많이 맞힌 팀이 높은 순위를 받습니다.'],
  voyage4: [
    'O라고 생각하면 왼쪽, X라면 오른쪽에 섭니다. 틀리면 자리에 앉습니다.',
    '문제 12개, 문제마다 10초가 주어집니다.',
    '5번 문제가 끝나면 패자부활 기회가 한 번 있습니다.',
    '끝까지 살아남은 팀원 비율이 높은 팀이 높은 순위를 받습니다.',
  ],
};

export function gameRules(s: AppState, v: VoyageId): string[] {
  return [...RULE_TEXT[v], `걸린 금화 ${GAME_POOLS[v]}개 · 1등 ${payoutFor(s, v)[0]}개`];
}

/** 순위 계산용 점수. OX는 생존자 수 ÷ 팀 인원, 입력 안 한 팀은 0 */
export function gameScores(s: AppState, v: VoyageId): Scores {
  const raw = s.games[v].scores;
  return Object.fromEntries(
    activeTeams(s).map((t) => {
      const x = raw[t.id] ?? 0;
      return [t.id, v === 'voyage4' ? x / Math.max(t.members, 1) : x];
    }),
  );
}

export interface PreviewRow {
  teamId: TeamId;
  /** 화면 표시용 원점수 (OX는 생존자 수) */
  raw: number;
  rank: number;
  award: number;
}

/** 확정 전 미리보기: 순위(공동 순위 포함)와 지급 금화 */
export function previewVoyage(s: AppState, v: VoyageId) {
  const scores = gameScores(s, v);
  const { awards, toReserve } = distribute(scores, payoutFor(s, v));
  const sorted = Object.keys(scores)
    .map(Number)
    .sort((a, b) => scores[b] - scores[a]);
  const rows: PreviewRow[] = sorted.map((id, i) => ({
    teamId: id,
    raw: s.games[v].scores[id] ?? 0,
    rank: i > 0 && Math.abs(scores[sorted[i - 1]] - scores[id]) < 1e-9 ? sorted.findIndex((x) => Math.abs(scores[x] - scores[id]) < 1e-9) + 1 : i + 1,
    award: awards[id],
  }));
  return { rows, toReserve, athenaTeamId: s.events.athenaTeamId };
}

/** 결과 확정 (C-05): 금화 지급 + 아테나 +2 + 타이브레이커 원자료 기록 */
export function confirmVoyage(s: AppState, v: VoyageId): { state: AppState; delta: Delta } {
  const r = confirmGame(s.ledger, v, gameScores(s, v), payoutFor(s, v), s.events.athenaTeamId);
  const raw = { ...s.games[v].scores };
  return {
    delta: r.delta,
    state: {
      ...s,
      ledger: r.ledger,
      games: { ...s.games, [v]: { scores: raw, confirmed: true } },
      stats: {
        oxSurvivors: v === 'voyage4' ? raw : s.stats.oxSurvivors,
        charades: v === 'voyage2' ? raw : s.stats.charades,
      },
      // 아테나의 가호는 "이번 구간"에만 적용
      events: { ...s.events, athenaTeamId: null },
    },
  };
}

/**
 * 결과 확정 + 발표 시작 (D55): 금화는 확정 때 바로 움직이고, 스크린은 live.reveal을 보고 꼴찌부터 한 묶음씩 공개한다.
 * 아테나 보너스는 실제로 받은 만큼(예비금 한도) 따로 표시한다
 */
export function startReveal(s: AppState, v: VoyageId): { state: AppState; delta: Delta } {
  const p = previewVoyage(s, v);
  const r = confirmVoyage(s, v);
  const ath = p.athenaTeamId;
  const row = p.rows.find((x) => x.teamId === ath);
  const bonus = row ? (r.delta[row.teamId] ?? 0) - row.award : 0;
  const groups = revealGroups(p.rows, row && bonus > 0 ? { teamId: row.teamId, bonus } : null);
  // 스크린에는 아직 띄우지 않는다 (started: false). 진행자가 순위를 확인하고 Space로 시작 (D64)
  return { delta: r.delta, state: { ...r.state, live: { ...r.state.live, reveal: { voyage: v, groups, shown: 0, toReserve: p.toReserve, started: false } } } };
}

/**
 * 결과 발표 한 걸음 (D64): 준비 상태면 발표 시작 → 다음 묶음 공개 → 다 보여 줬으면 발표를 닫는다.
 * 닫은 뒤에는 배가 발표 직전 자리에 멈춰 있고(payoutPending), 진행자가 한 번 더 넘기면 전진한다 (finishPayout)
 */
export function advanceReveal(s: AppState): AppState {
  const rv = s.live.reveal;
  if (!rv) return s;
  if (rv.started === false) return { ...s, live: { ...s.live, reveal: { ...rv, started: true } } };
  if (rv.shown < rv.groups.length) return { ...s, live: { ...s.live, reveal: { ...rv, shown: rv.shown + 1 } } };
  return { ...s, live: { ...s.live, reveal: null, payoutPending: rv.voyage } };
}

/** 배 전진·순위판 재정렬을 시작했으니 대기를 푼다 */
export const finishPayout = (s: AppState): AppState => ({ ...s, live: { ...s.live, payoutPending: null } });

/**
 * 팀 수 변경 (T-01, D48). n은 참가 중인 팀 수.
 * - 금화가 움직이기 전: 번호 순서대로 n팀을 새로 짜고 원장을 다시 만든다 (이름·인원 유지)
 * - 진행 중 늘리기: 해체한 팀부터 다시 참가시키고, 모자라면 새 팀을 만든다. 늘어난 팀은 금화 0개
 * - 진행 중 줄이기: 어느 팀을 뺄지는 진행자가 해체로 골라야 한다
 */
export function setTeamCount(s: AppState, n: number): AppState {
  if (n < MIN_TEAMS || n > MAX_TEAMS) throw new Error(`팀 수는 ${MIN_TEAMS}~${MAX_TEAMS}팀입니다`);
  const fresh = newLedger([]);
  const untouched = s.ledger.reserve === fresh.reserve && Object.values(s.ledger.coins).every((c) => c === 0) && s.events.slots.length === 0;
  if (untouched) {
    const teams = makeTeams(n).map((t) => {
      const old = s.teams.find((o) => o.id === t.id);
      return old ? { ...t, name: old.name, members: old.members } : t;
    });
    return { ...s, teams, ledger: newLedger(teams.map((t) => t.id)) };
  }
  let need = n - activeTeams(s).length;
  if (need < 0) throw new Error('진행 중에는 뺄 팀을 골라 해체해 주세요 (팀 관리 탭의 "해체…")');
  let teams = s.teams.map((t) => (!t.active && need > 0 ? (need--, { ...t, active: true }) : t));
  const added = makeTeams(teams.length + need).slice(teams.length);
  teams = [...teams, ...added];
  const coins = { ...s.ledger.coins };
  for (const t of teams) coins[t.id] ??= 0;
  return { ...s, teams, ledger: { ...s.ledger, coins } };
}

/**
 * 진행 초기화 (D32): 금화·이벤트·게임 결과·로그·단계·타이머를 처음으로.
 * 팀 이름·인원, 문제, 설정, 지급표, 진행자 대본은 유지하고, 해체한 팀은 다시 참가시킨다.
 * 테스트 모드에서 '실제 진행 시작'을 누를 때도 이것으로 실제 칸의 첫 상태를 만든다
 */
export function resetProgress(s: AppState): AppState {
  const fresh = createInitialState(s.teams.length, s.questions);
  return {
    ...fresh,
    teams: s.teams.map((t) => ({ ...t, active: true })),
    payoutOverrides: s.payoutOverrides,
    settings: s.settings,
    scripts: s.scripts,
  };
}

/** 팀 해체·병합 (T-04) */
export function disbandTeam(s: AppState, fromId: TeamId, intoId: TeamId | 'reserve'): AppState {
  // 마이너스 금화를 예비금으로 돌리면 예비금이 마이너스가 된다. 빚은 다른 팀이 떠안게 한다
  if (intoId === 'reserve' && s.ledger.coins[fromId] < 0) throw new Error('금화가 마이너스인 팀은 예비금으로 해체할 수 없습니다. 다른 팀에 합쳐 주세요');
  // 'reserve'면 그 팀 금화를 예비금으로 돌려준다 (D48)
  const ledger =
    intoId === 'reserve'
      ? { ...s.ledger, coins: { ...s.ledger.coins, [fromId]: 0 }, reserve: s.ledger.reserve + s.ledger.coins[fromId] }
      : mergeTeam(s.ledger, fromId, intoId);
  return {
    ...s,
    ledger,
    teams: s.teams.map((t) => (t.id === fromId ? { ...t, active: false } : t)),
    events: {
      ...s.events,
      lastTeamId: s.events.lastTeamId === fromId ? null : s.events.lastTeamId,
      // 이 팀이 추첨돼 있었으면 추첨 취소 (룰렛 때 팀부터 다시 뽑는다)
      pending: s.events.pending?.teamId === fromId ? null : s.events.pending,
      // 아테나 +2 취소. 금화는 예비금에 그대로 남는다
      athenaTeamId: s.events.athenaTeamId === fromId ? null : s.events.athenaTeamId,
    },
  };
}

/** 해체한 팀을 다시 참가시킨다. 금화 0개에서 시작 (D48) */
export function rejoinTeam(s: AppState, id: TeamId): AppState {
  return { ...s, teams: s.teams.map((t) => (t.id === id ? { ...t, active: true } : t)), ledger: { ...s.ledger, coins: { ...s.ledger.coins, [id]: 0 } } };
}

/** 직접 수정 (C-06) */
export function adjustTeam(s: AppState, id: TeamId, amount: number): AppState {
  return { ...s, ledger: adjustCoins(s.ledger, id, amount) };
}

// ---------- 선원 교류 미션 (D66): 쉬는 시간이 끝나면 정비 단계 안에서 ----------

/** 미션 시작: 스크린이 미션 화면으로 바뀌고 미션 타이머(설정, 기본 2분)가 바로 돈다 */
export function startMission(s: AppState, now: number): AppState {
  return { ...s, live: { ...s.live, mission: { teams: [] }, eventTimer: startTimer(newTimer(s.settings.times.mission * 1000), now) } };
}

/**
 * 나온 선원의 팀 인정·취소. 서로 다른 팀만 설정 인원(기본 3팀)까지, 인정하면 예비금에서 보상(기본 1개, 예비금 한도까지).
 * 다시 누르면 취소하고 받은 만큼 예비금으로 돌려준다. 더 받을 수 없으면 이유를 담아 오류
 */
export function toggleMissionTeam(s: AppState, id: TeamId): { state: AppState; delta: Delta } {
  const m = s.live.mission;
  if (!m) throw new Error('미션이 시작되지 않았습니다');
  const found = m.teams.find((t) => t.id === id);
  if (found) {
    const state = { ...s, ledger: adjustCoins(s.ledger, id, -found.amount), live: { ...s.live, mission: { teams: m.teams.filter((t) => t.id !== id) } } };
    return { state, delta: { [id]: -found.amount } };
  }
  const { count, reward } = s.settings.mission;
  if (m.teams.length >= count) throw new Error(`이미 ${count}팀이 성공했습니다. 다른 팀을 인정하려면 먼저 한 팀을 취소하세요`);
  const amount = Math.min(reward, Math.max(0, s.ledger.reserve));
  if (amount <= 0) throw new Error('예비금이 없어 금화를 줄 수 없습니다');
  const state = { ...s, ledger: adjustCoins(s.ledger, id, amount), live: { ...s.live, mission: { teams: [...m.teams, { id, amount }] } } };
  return { state, delta: { [id]: amount } };
}

// ---------- 랜덤 이벤트 (E-01 ~ E-07) ----------

export const usedEvents = (s: AppState): EventId[] => s.events.slots.flatMap((x) => (x.eventId ? [x.eventId] : []));
export const slotResult = (s: AppState, slot: number) => s.events.slots.find((x) => x.slot === slot);

/** 슬롯에 이벤트를 기록하고 즉시 효과를 적용 (보물섬은 판정 때 금화 변동) */
export function manualEvent(s: AppState, slot: number, eventId: EventId, teamId: TeamId, otherId: TeamId | null): { state: AppState; delta: Delta } {
  if (slotResult(s, slot)) throw new Error(`이벤트 ${slot}은 이미 진행했습니다`);
  const r = applyEvent(s.ledger, eventId, { teamId, otherId: otherId ?? undefined, success: false });
  return {
    delta: r.delta,
    state: {
      ...s,
      ledger: r.ledger,
      events: {
        slots: [...s.events.slots, { slot, eventId, teamId, otherId, skipped: false, success: null, amount: r.delta[teamId] ?? 0 }],
        lastTeamId: teamId,
        // 아테나는 이제 이벤트 때 바로 +2 (D69). athenaTeamId는 그 전 저장본(확정 때 +2를 기다리는 팀)에만 남아 있다
        athenaTeamId: s.events.athenaTeamId,
        pending: null,
      },
    },
  };
}

/** 팀 추첨 후보: 활성 팀 전부 (D40: 이미 걸린 팀도 다시 걸릴 수 있다). 스크린의 불빛도 이 순서로 돈다 */
export function drawCandidates(s: AppState): TeamId[] {
  return activeTeams(s).map((t) => t.id);
}

/** 팀 추첨 (D33): 이 슬롯의 대상 팀만 먼저 정한다. 금화는 룰렛 때 움직인다 */
export function drawTeam(s: AppState, slot: number, rng: Rng): AppState {
  if (slotResult(s, slot)) throw new Error(`이벤트 ${slot}은 이미 진행했습니다`);
  if (s.events.pending?.slot === slot) throw new Error(`이벤트 ${slot}의 팀은 이미 뽑았습니다`);
  const teamId = pickTeam(drawCandidates(s), null, rng);
  return { ...s, events: { ...s.events, pending: { slot, teamId } } };
}

/**
 * 룰렛 (E-02~E-04): 남은 이벤트와 상대 팀을 무작위로 뽑는다. 대상 팀은 팀 추첨 결과를 쓰고,
 * 추첨을 건너뛰었으면 여기서 뽑는다. 넣을 이벤트가 없으면 빈 슬롯
 */
export function rollEvent(s: AppState, slot: number, rng: Rng): { state: AppState; delta: Delta } {
  if (slotResult(s, slot)) throw new Error(`이벤트 ${slot}은 이미 진행했습니다`);
  const eventId = pickEvent(slot, usedEvents(s), rng);
  if (!eventId) return { state: skipSlots(s, [slot]), delta: {} };
  const ids = activeTeams(s).map((t) => t.id);
  const pending = s.events.pending?.slot === slot ? s.events.pending.teamId : null;
  const teamId = pending ?? pickTeam(ids, null, rng);
  const otherId = NEEDS_OTHER_TEAM.has(eventId) ? pickOtherTeam(ids, teamId, rng) : null;
  return manualEvent(s, slot, eventId, teamId, otherId);
}

/** 보물섬 미션 성공·실패 판정 (성공 시 +4, 예비금 한도까지) */
export function resolveTreasure(s: AppState, slot: number, success: boolean): { state: AppState; delta: Delta } {
  const r = slotResult(s, slot);
  if (r?.eventId !== 'treasure' || r.success !== null) throw new Error('판정할 보물섬 미션이 없습니다');
  const applied = applyEvent(s.ledger, 'treasure', { teamId: r.teamId!, success });
  return {
    delta: applied.delta,
    state: {
      ...s,
      ledger: applied.ledger,
      events: { ...s.events, slots: s.events.slots.map((x) => (x.slot === slot ? { ...x, success, amount: applied.delta[r.teamId!] ?? 0 } : x)) },
    },
  };
}

/** 건너뛰기 (E-07): 아직 진행 안 한 슬롯을 skipped로 */
export function skipSlots(s: AppState, slots: number[]): AppState {
  const add = slots
    .filter((n) => !slotResult(s, n))
    .map((slot) => ({ slot, eventId: null, teamId: null, otherId: null, skipped: true, success: null }));
  const pending = s.events.pending && slots.includes(s.events.pending.slot) ? null : s.events.pending;
  return { ...s, events: { ...s.events, pending, slots: [...s.events.slots, ...add].sort((a, b) => a.slot - b.slot) } };
}

/** 지급표 수정 (C-03). 현재 활성 팀 수 기준, 합이 풀과 같아야 한다. null이면 기본 지급표로 되돌림 */
export function setPayoutOverride(s: AppState, pool: number, table: number[] | null): AppState {
  const n = activeTeams(s).length;
  const key = `${n}-${pool}`;
  const overrides = { ...s.payoutOverrides };
  if (table === null) {
    delete overrides[key];
    return { ...s, payoutOverrides: overrides };
  }
  if (table.length !== n) throw new Error(`지급표는 ${n}개여야 합니다 (현재 ${table.length}개)`);
  if (table.some((x) => !Number.isInteger(x) || x < 0)) throw new Error('지급 금화는 0 이상의 정수여야 합니다');
  const sum = table.reduce((a, b) => a + b, 0);
  if (sum !== pool) throw new Error(`합계가 ${sum}개입니다. 풀 ${pool}개와 같아야 합니다`);
  return { ...s, payoutOverrides: { ...overrides, [key]: table } };
}

// ---------- 상품 공개 (D70) ----------

/** 상품 공개 순서: 최종 순위의 꼴찌 순위부터 1위까지, 공동 순위는 한 묶음 */
export const prizeOrder = (s: AppState) => prizeGroups(standings(s));

/**
 * 정박 단계 Space 한 번: 카드판 띄우기 → 꼴찌 순위부터 한 묶음씩 공개 → 모든 배 공통 상품 → 끝.
 * 끝이면 null (진행자 창이 다음 단계로 넘긴다)
 */
export function stepPrizeReveal(s: AppState, now: number): AppState | null {
  const cur = s.live.prizeReveal;
  const shown = cur ? cur.shown + 1 : 0;
  if (shown > prizeOrder(s).length + 1) return null;
  return { ...s, live: { ...s.live, prizeReveal: { shown, at: now } } };
}
