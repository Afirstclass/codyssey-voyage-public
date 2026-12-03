// 진행 탭의 게임 4종·이벤트 조작 (G-01~G-04, E-01~E-07)
import { OPENING_CUTS, openingCut } from '../state/opening';
import { playSegment, playSfx, preloadClip, startDrumroll, stopClip } from '../audio/audio';
import { drumMs } from '../games/prizes';
import { EVENT_IDS, EVENT_NAMES, isAllowedInSlot, NEEDS_OTHER_TEAM, SLOT_COUNT, type EventId } from '../engine/events';
import type { VoyageId } from '../engine/ledger';
import {
  charadesDone,
  fmtSec,
  openCategories,
  drawWord,
  gameMs,
  MAX_PASSES,
  questionCount,
  REVIVAL_AFTER,
  scoresFromMarks,
  toggleZoomMark,
  ZOOM_POINTS,
  ZOOM_STAGE_NAMES,
  zoomScores,
  SONG_CLIPS,
  SONG_HIGHLIGHT_SEC,
  clipForKey,
  startGame,
  type LiveGame,
} from '../games/logic';
import { activeTeams, prizeOrder, stepPrizeReveal, drawCandidates, toggleMissionTeam, drawTeam, manualEvent, resolveTreasure, rollEvent, skipSlots, slotResult, teamName, usedEvents } from '../state/actions';
import { CAULDRON_MS, cauldronPlan, drawPlan, EVENT_MOOD, heartbeats, HIT_PAUSE_MS, OTHER_DRAW_MS, OTHER_GAP_MS, REVEAL_HOLD_MS, revealDelay, TEAM_DRAW_MS, TEAM_TAIL_MS, WHEEL_CRAWL_AT, WHEEL_MS, wheelEnd, wheelTicks } from '../games/draw';
import { slotOf, voyageOf } from '../state/phases';
import type { Store } from '../state/store';
import { addTime, newTimer, startTimer, toggleTimer } from '../state/timer';
import type { AppState } from '../state/types';
import type { Sync } from '../sync/channel';
import { rulesHtml } from '../screen/gameViews';
import { timerHtml } from '../screen/timerView';
import { TEAM_HOLD_MS } from '../screen/eventScene';
import { esc } from './panels';

/** 슬롯이 어느 항해의 시작/종료인지 */
export const slotLabel = (slot: number) => `항해 ${Math.ceil(slot / 2)} ${slot % 2 ? '시작' : '종료'}`;

/** onEffectEnd: 연출이 끝나거나 건너뛰었을 때 (진행자 창이 이벤트 결과 BGM으로 바꾼다) */
export function gameControls(store: Store, sync: Sync, notify: (msg: string) => void, onEffectEnd: () => void = () => {}) {
  const now = () => Date.now();

  /** 항해 단계에 들어오면 그 구간 게임을 준비 (이미 진행 중이면 유지) */
  function ensureGame(s: AppState): AppState {
    const v = voyageOf(s.phase);
    if (!s.phase.startsWith('voyage') || !v || s.live.game?.voyage === v) return s;
    return { ...s, live: { ...s.live, game: startGame(v) } };
  }

  const game = () => store.state.live.game!;
  /** 확대 사진: 이번 문제에서 맞힌 팀이 있는지 (맞힌 팀은 지금 단계에서만 누를 수 있어 곧 이 단계에서 맞힘) */
  const zoomAnswered = (g: LiveGame) => Object.keys(g.zoomMarks[g.index] ?? {}).length > 0;
  /** 장면이 넘어가자마자 도는 타이머 (D63): 확대 사진 단계·OX 문제·몸으로 말해요 차례. 노래 퀴즈·장기자랑은 수동 */
  const running = (ms: number) => startTimer(newTimer(ms), now());
  // more가 live를 바꾸면(예: 항해 일지 켜기) 그 값을 살린 채 game만 바꾼다
  const patch = (fn: (g: LiveGame, s: AppState) => Partial<LiveGame>, more: (s: AppState) => Partial<AppState> = () => ({})) =>
    store.set((s) => {
      const m = more(s);
      return { ...s, ...m, live: { ...s.live, ...m.live, game: { ...s.live.game!, ...fn(s.live.game!, s) } } };
    });

  /** 게임 점수(입력 중 값)를 바꾼다. 확정 전이라 스크린에는 보이지 않음 */
  const withScores = (s: AppState, v: VoyageId, scores: Record<number, number>): Partial<AppState> => ({
    games: { ...s.games, [v]: { ...s.games[v], scores } },
  });

  // ---------- 노래 퀴즈 음원 ----------
  /** 지금 문제 음원을 start초부터 sec초 재생 (정답 공개 때는 하이라이트) */
  async function playSong(at: 'start' | 'highlight', sec: number) {
    const g = store.state.live.game;
    const q = g && store.state.questions.song[g.index];
    if (!q) return;
    try {
      await playSegment(q.audio, q[at], sec);
    } catch {
      notify(`음원을 재생할 수 없습니다: ${q.audio}`);
    }
  }

  /** 듣기 길이 버튼(0.1~1.0초): 문제 단계에서만. 스크린에 들려준 길이를 표시한다. 상의 타이머는 건드리지 않음 (수동) */
  function playClip(sec: number) {
    const g = store.state.live.game;
    if (g?.voyage !== 'voyage3' || g.step !== 'question') return;
    patch(() => ({ clip: { sec, at: now() } }));
    playSong('start', sec);
  }

  /** P: 문제 단계면 마지막 길이를 다시, 정답 공개 뒤면 하이라이트를 다시 */
  function replaySong() {
    const g = store.state.live.game;
    if (g?.voyage !== 'voyage3') return;
    if (g.step === 'reveal') playSong('highlight', SONG_HIGHLIGHT_SEC);
    else if (g.clip) playClip(g.clip.sec);
  }

  /** 노래 문제 시작: 상의 타이머는 멈춘 채 준비하고 음원을 미리 디코딩해 둔다 */
  function songQuestion(s: AppState, index: number): Partial<LiveGame> {
    const q = s.questions.song[index];
    if (q) preloadClip(q.audio).catch(() => notify(`음원을 불러올 수 없습니다: ${q.audio}`));
    return { index, step: 'question', clip: null, timer: newTimer(gameMs(s, 'song')) };
  }

  // ---------- 스크린 연출 건너뛰기 ----------
  // 컷신·이벤트 추첨 연출이 도는 동안 첫 Space(다음)는 연출만 끝내고, 다음 Space부터 원래 동작을 한다.
  // 연출 길이는 스크린과 같은 상수로 이 창에서 계산한다 (스크린이 '끝났다'고 알려 주는 신호는 없음)
  let effectUntil = 0;
  /** 연출에 맞춰 예약한 효과음 (건너뛰거나 단계를 옮기면 취소) */
  let sfxTimers: number[] = [];
  const later = (fn: () => void, ms: number) => void sfxTimers.push(window.setTimeout(fn, ms));
  /** 연출 끝에 낼 효과음 (건너뛸 때 바로 낸다) */
  let finalSfx: (() => void) | null = null;
  /** 연출 중 이어지는 소리(드럼롤)를 멈추는 함수 */
  let stoppers: (() => void)[] = [];
  /** 이벤트 추첨 중 BGM 배율 (D68): 드럼롤 때 낮추고, 멈춘 뒤 정적에는 거의 끈다. 바뀌면 BGM을 다시 맞춘다 */
  let duck = 1;
  const setDuck = (v: number) => {
    duck = v;
    onEffectEnd();
  };

  /** 연출이 ms 동안 돈다고 기록 */
  function effectStart(ms: number, final: (() => void) | null = null) {
    effectUntil = now() + ms;
    finalSfx = final;
    if (ms > 0) later(onEffectEnd, ms);
  }

  /** 연출이 아직 도는 중인지 (이벤트 결과 BGM을 미루는 데 쓴다) */
  const effectActive = () => now() < effectUntil;

  /** 단계를 옮길 때: 남은 연출 효과음을 지우고 기록을 비운다 (스크린도 단계가 바뀌면 남은 연출을 지운다) */
  function effectClear() {
    sfxTimers.forEach(clearTimeout);
    sfxTimers = [];
    stoppers.forEach((f) => f());
    stoppers = [];
    duck = 1;
    effectUntil = 0;
    finalSfx = null;
  }

  /** 연출 중이면 끝내고 true. 아니면 false (원래 Space 동작) */
  function skipEffect(): boolean {
    if (now() >= effectUntil) return false;
    const fin = finalSfx;
    effectClear();
    sync.cue({ kind: 'skip' });
    // 상품 공개 두구두구(D70)도 상태로 그린다: 시작 시각을 아주 옛날로 돌려 카드가 바로 뒤집히게
    const pr = store.state.live.prizeReveal;
    if (pr) store.set((x) => ({ ...x, live: { ...x.live, prizeReveal: { ...pr, at: 0 } } }));
    // 솥 추첨(D69)은 상태로 그리므로 시작 시각을 당겨 스크린이 바로 결과를 보이게 한다
    if (store.state.live.game?.step === 'draw') patch((g) => ({ draw: g.draw && { ...g.draw, at: now() - CAULDRON_MS } }));
    fin?.();
    onEffectEnd();
    return true;
  }

  // ---------- Space: 다음 문제/단계. 게임이 끝났으면 false (단계 이동으로 넘김) ----------
  function next(): boolean {
    const s = store.state;
    const g = s.live.game;
    if (!g || g.voyage !== voyageOf(s.phase) || g.step === 'done') return false;
    const count = questionCount(s, g.voyage);

    // 몸으로 말해요: 다음 팀 기다리는 중이면 솥 추첨(D69), 추첨이 끝났으면 분야 고르기, 팀 차례 중이면 그 팀 끝내기.
    // 분야를 고르는 중이면 다음 단계로 넘긴다 (false)
    if (g.voyage === 'voyage2') {
      if (g.step === 'ready') startDraw();
      else if (g.step === 'draw') chooseTeam(g.teamId!);
      else if (g.step === 'turn') endTurn();
      else return false;
      return true;
    }

    // 노래: 규칙 → 문제(버튼으로 듣기) → 정답 공개(하이라이트) → 다음 문제
    if (g.voyage === 'voyage3') {
      stopClip();
      if (g.step === 'ready') patch((_, x) => ({ ...songQuestion(x, 0) }), (x) => ({ live: { ...x.live, logbook: true } }));
      else if (g.step === 'question') reveal();
      else if (g.index + 1 < count) patch((_, x) => songQuestion(x, g.index + 1));
      else patch(() => ({ step: 'done', timer: null, clip: null }));
      return true;
    }

    // 확대 사진: 어려움 → 보통 → 쉬움 → 정답 공개 → 다음 문제. 단계마다 새 타이머
    if (g.voyage === 'voyage1') {
      const ms = gameMs(s, 'zoom');
      if (g.step === 'ready') patch(() => ({ index: 0, stage: 0, step: 'question', timer: running(ms) }), (x) => ({ live: { ...x.live, logbook: true } }));
      // 선착순 (D65): 화이트보드라 다른 팀 답이 보이므로, 이 단계에서 맞힌 팀이 한 팀이라도 있으면 정답 공개
      else if (g.step === 'question' && zoomAnswered(g)) reveal();
      else if (g.step === 'question' && g.stage < 2) patch(() => ({ stage: g.stage + 1, timer: running(ms) }));
      else if (g.step === 'question') reveal();
      else if (g.index + 1 < count) patch(() => ({ index: g.index + 1, stage: 0, step: 'question', timer: running(ms) }));
      else patch(() => ({ step: 'done', timer: null }));
      return true;
    }

    // OX: 문제 → (정답 공개) → 다음 문제
    const ms = gameMs(s, 'ox');
    if (g.step === 'ready') patch(() => ({ index: 0, step: 'question', timer: running(ms) }));
    else if (g.revival) patch(() => ({ revival: false, index: g.index + 1, step: g.index + 1 < count ? 'question' : 'done', timer: g.index + 1 < count ? running(ms) : null }));
    else if (g.index + 1 < count) patch(() => ({ index: g.index + 1, step: 'question', timer: running(ms) }));
    else patch(() => ({ step: 'done', timer: null }));
    return true;
  }

  /** 스크린 항해 일지 켜고 끄기 (모든 장면). 게임 중엔 게임 점수, 그 밖엔 금화 순위가 보인다 */
  function toggleBoard() {
    store.set((s) => ({ ...s, live: { ...s.live, logbook: !s.live.logbook } }));
  }

  function reveal() {
    const g = store.state.live.game;
    if (!g) return;
    if (g.voyage === 'voyage3' && g.step === 'question') {
      // 정답 공개: 상의 타이머를 멈추고 하이라이트를 들려준다
      patch((x) => ({ step: 'reveal', clip: null, timer: x.timer && { ...x.timer, endsAt: null, leftMs: 0 } }));
      playSong('highlight', SONG_HIGHLIGHT_SEC);
    } else if ((g.voyage === 'voyage1' || g.voyage === 'voyage4') && g.step === 'question') {
      // 확대 사진은 맞힌 팀이 있을 때만 정답 효과음 (아무도 못 맞혀 공개할 때는 조용히, D67)
      if (g.voyage === 'voyage1' && zoomAnswered(g)) playSfx('correct', vol());
      patch((x) => ({ step: 'reveal', timer: x.timer && { ...x.timer, endsAt: null, leftMs: 0 } }));
    }
  }

  /** 도는 중(또는 멈춘) 타이머에 시간 더하기·빼기 (D50). 대상은 시작/정지(T)와 같다 */
  function addGameTime(ms: number) {
    const s = store.state;
    if ((slotOf(s.phase) || s.phase === 'maintenance' || s.phase === 'boarding') && s.live.eventTimer) {
      store.set((x) => ({ ...x, live: { ...x.live, eventTimer: addTime(x.live.eventTimer!, ms, now()) } }));
    } else if (s.live.game?.timer) {
      patch((g) => ({ timer: addTime(g.timer!, ms, now()) }));
    }
  }
  /** 타이머 옆 +10초 / −10초 버튼 */
  const plusMinus = '<button data-act="addTime" data-ms="-10000">−10초</button><button data-act="addTime" data-ms="10000">+10초</button>';

  function toggleGameTimer() {
    const s = store.state;
    if ((slotOf(s.phase) || s.phase === 'maintenance' || s.phase === 'boarding') && s.live.eventTimer) {
      store.set((x) => ({ ...x, live: { ...x.live, eventTimer: toggleTimer(x.live.eventTimer!, now()) } }));
    } else if (s.live.game?.timer) {
      patch((g) => ({ timer: toggleTimer(g.timer!, now()) }));
    }
  }

  // ---------- 몸으로 말해요 ----------
  const rng = Math.random;

  /**
   * 다음 팀 솥 추첨 (D69): 아직 안 한 팀 중 무작위 1팀. 한 팀만 남았으면 추첨 없이 바로 그 팀.
   * 스크린은 상태(draw.at)만 보고 같은 시간표(games/draw.ts)로 거품을 터뜨리고, 소리는 이 창에서 낸다
   */
  function startDraw() {
    const s = store.state;
    const ids = activeTeams(s)
      .filter((t) => s.games.voyage2.scores[t.id] === undefined)
      .map((t) => t.id);
    if (ids.length === 0) return;
    if (ids.length === 1) return chooseTeam(ids[0]);
    const target = ids[Math.floor(rng() * ids.length)];
    patch(() => ({ step: 'draw', teamId: target, draw: { ids, at: now() } }));
    const poof = () => playSfx('poof', vol());
    effectStart(CAULDRON_MS, poof);
    // 보글보글 끓는 소리(두 거품 대결 전까지), 거품이 터질 때 톡, 대결 중엔 정적 속 심장박동, 이름이 드러날 때 펑
    const plan = cauldronPlan(ids, target);
    for (let at = 0; at < plan.duel; at += 140 + Math.random() * 120) later(() => playSfx('bubble', vol()), at);
    [300, 1100].forEach((at, k) => later(() => playSfx('heartbeat', vol() * (0.8 + 0.2 * k)), plan.duel + at));
    for (const p of plan.pops) later(() => playSfx('pop', vol()), p.at);
    later(poof, CAULDRON_MS);
  }

  /** 팀 고르기 → 분야 고르기 단계 (D54). 스크린에 분야판이 뜬다 */
  function chooseTeam(teamId: number) {
    const s = store.state;
    const g = s.live.game!;
    // 분야가 없으면(제시어에 분야를 안 적은 경우) 바로 시작
    // 첫 팀을 고르면 게임 시작: 항해 일지를 켠다
    if (g.index === 0) store.set((x) => ({ ...x, live: { ...x.live, logbook: true } }));
    if (openCategories(s.questions.charades, g.picks ?? {}, g.usedWords).length === 0) return startTurn(teamId, null);
    patch(() => ({ step: 'pick', teamId, draw: null }));
  }

  /** 팀이 고른 분야로 차례 시작. 분야는 선착순이라 그 팀 것이 된다 */
  function startTurn(teamId: number, category: string | null) {
    patch(
      (g, s) => {
        const word = drawWord(s.questions.charades, g.usedWords, rng, category);
        return {
          step: 'turn',
          teamId,
          category,
          picks: category ? { ...(g.picks ?? {}), [category]: teamId } : (g.picks ?? {}),
          word,
          usedWords: word ? [...g.usedWords, word] : g.usedWords,
          timer: running(gameMs(s, 'charades')),
          flash: null,
        };
      },
      (s) => withScores(s, 'voyage2', { ...s.games.voyage2.scores, [teamId]: s.games.voyage2.scores[teamId] ?? 0 }),
    );
  }

  function endTurn() {
    patch((g, s) => {
      return { step: charadesDone(s) ? 'done' : 'ready', teamId: null, category: null, word: null, timer: null, index: g.index + 1 };
    });
  }

  function judge(kind: 'correct' | 'pass' | 'invalid') {
    const g = store.state.live.game;
    if (g?.voyage !== 'voyage2' || g.step !== 'turn' || g.teamId === null) return;
    const id = g.teamId;
    if (kind === 'pass' && (g.passes[id] ?? 0) >= MAX_PASSES) return notify(`패스는 팀당 ${MAX_PASSES}회까지입니다`);
    if (kind === 'correct') playSfx('correct', vol()); // 맞힘 효과음 (D67)
    patch(
      (x, s) => {
        const word = drawWord(s.questions.charades, x.usedWords, rng, x.category ?? null);
        return {
          word,
          usedWords: word ? [...x.usedWords, word] : x.usedWords,
          flash: { kind, at: now() },
          passes: kind === 'pass' ? { ...x.passes, [id]: (x.passes[id] ?? 0) + 1 } : x.passes,
        };
      },
      (s) => (kind === 'correct' ? withScores(s, 'voyage2', { ...s.games.voyage2.scores, [id]: (s.games.voyage2.scores[id] ?? 0) + 1 }) : {}),
    );
  }

  // ---------- 이벤트 ----------
  // 이벤트 추첨 (D33): E 한 번 = 팀 추첨(현상수배 포스터), 한 번 더 = 조타륜.
  // 효과음은 스크린 연출과 같은 시간표(games/draw.ts)로 이 창에서 예약한다
  const vol = () => store.state.settings.bgmVolume;

  /** 딱딱 소리 예약. gap(ms)보다 촘촘한 소리는 건너뛴다 (처음 빠르게 돌 때 소리가 뭉개지지 않도록) */
  function scheduleTicks(times: number[], offset = 0, gap = 45) {
    let last = -Infinity;
    for (const t of times) {
      if (t - last < gap) continue;
      last = t;
      later(() => playSfx('tick', vol()), offset + t);
    }
  }

  function teamDraw() {
    const s = store.state;
    const slot = slotOf(s.phase);
    if (!slot || slotResult(s, slot) || s.events.pending?.slot === slot) return;
    const next = drawTeam(s, slot, Math.random);
    const teamId = next.events.pending!.teamId;
    const candidates = drawCandidates(s);
    // 스크린이 상태보다 먼저 연출을 시작하도록 신호를 먼저 보낸다
    sync.cue({ kind: 'teamDraw', slot, teamId, candidates });
    store.commit(`이벤트 ${slot} 팀 추첨: ${teamName(s, teamId)}`, () => next);
    // 탈락식 (D68): 포스터가 하나씩 꺼질 때·불빛이 옮길 때 딱, 심장박동, 멈춘 뒤 정적, 단검이 꽂힐 때 쾅
    const stop = () => playSfx('roulette', vol());
    effectStart(TEAM_DRAW_MS + TEAM_HOLD_MS, stop);
    // 마지막 불빛 3번은 슬로우모션 (TEAM_TAIL_MS)
    drawSounds(candidates, teamId, TEAM_DRAW_MS, 0, TEAM_TAIL_MS);
    later(stop, TEAM_DRAW_MS + HIT_PAUSE_MS);
  }

  /** 탈락식 추첨 소리 (offset ms 뒤 시작): 탈락·불빛 딱 + 심장박동 */
  function drawSounds(ids: number[], target: number, ms: number, offset: number, tail = 0) {
    const p = drawPlan(ids, target, ms, undefined, tail);
    scheduleTicks([...p.out.map((o) => o.at), ...p.hops.map((h) => h.at)].sort((a, b) => a - b), offset);
    for (const b of heartbeats(ms)) later(() => playSfx('heartbeat', vol() * b.gain), offset + b.at);
  }

  /** E·버튼: 팀을 아직 안 뽑았으면 팀 추첨, 뽑았으면 조타륜 */
  function roulette() {
    const s = store.state;
    const slot = slotOf(s.phase);
    if (!slot || slotResult(s, slot)) return;
    if (s.events.pending?.slot !== slot) return teamDraw();
    const r = rollEvent(s, slot, Math.random);
    const res = slotResult(r.state, slot)!;
    const others = res.teamId ? activeTeams(s).map((t) => t.id).filter((id) => id !== res.teamId) : [];
    const mood = res.eventId ? EVENT_MOOD[res.eventId] : 'neutral';
    const moodSfx = () => mood !== 'neutral' && playSfx(mood === 'good' ? 'coin' : 'thunder', vol());
    // 연출 시간을 결과 저장보다 먼저 기록한다: 저장 직후 BGM이 결과 곡(폭풍·순풍)으로 바뀌어 결과를 미리 드러내지 않도록.
    // 건너뛰면 결과 두루마리와 함께 결과 효과음만 낸다
    if (res.eventId) effectStart(revealDelay(!!res.otherId), moodSfx);
    sync.cue({ kind: 'roulette', slot, eventId: res.eventId, teamId: res.teamId, otherId: res.otherId, others });
    store.commit(eventLogText(r.state, slot), () => withEventTimer(r.state, res.eventId), r.delta);
    if (!res.eventId) return;
    // 칸을 넘을 때 부드러운 톡(빠를 땐 110ms마다 하나만) + BGM 낮춤 → 슬로우모션(기어가기)에 BGM을 더 낮추고 느린 심장박동
    // → 멈추면 딩, 정적(BGM 거의 끔) → 결과 (D68)
    scheduleTicks(wheelTicks(wheelEnd(res.eventId, slot), WHEEL_MS), 0, 110);
    setDuck(0.35);
    later(() => setDuck(0.15), WHEEL_CRAWL_AT);
    [200, 1150, 2100].forEach((at, k) => later(() => playSfx('heartbeat', vol() * (0.7 + 0.15 * k)), WHEEL_CRAWL_AT + at));
    later(() => playSfx('roulette', vol()), WHEEL_MS);
    if (res.otherId) {
      const at = WHEEL_MS + OTHER_GAP_MS;
      drawSounds(others, res.otherId, OTHER_DRAW_MS, at);
      later(() => playSfx('roulette', vol()), at + OTHER_DRAW_MS + HIT_PAUSE_MS);
    }
    later(() => setDuck(0.05), revealDelay(!!res.otherId) - REVEAL_HOLD_MS);
    later(() => {
      setDuck(1); // 결과 두루마리와 함께 결과 곡을 원래 볼륨으로
      moodSfx();
    }, revealDelay(!!res.otherId));
  }

  const withEventTimer = (s: AppState, e: EventId | null): AppState => ({
    ...s,
    live: { ...s.live, eventTimer: e === 'treasure' ? newTimer(gameMs(s, 'treasure')) : null },
  });

  function eventLogText(s: AppState, slot: number) {
    const r = slotResult(s, slot)!;
    if (!r.eventId) return `이벤트 ${slot}: 넣을 수 있는 이벤트가 없어 건너뜀`;
    const other = r.otherId ? ` (상대: ${teamName(s, r.otherId)})` : '';
    return `이벤트 ${slot}: ${EVENT_NAMES[r.eventId]} → ${teamName(s, r.teamId!)}${other}`;
  }

  // ---------- 화면 ----------

  /** 확대 사진 정답 팀 버튼: 맞힌 팀은 받은 점수 표시, 다시 누르면 해제 */
  function zoomMarksHtml(s: AppState, g: LiveGame): string {
    const marked = g.zoomMarks[g.index] ?? {};
    const pts = ZOOM_POINTS[g.stage];
    return `<div class="marks">${activeTeams(s)
      .map((t) => {
        const st = marked[t.id];
        return `<button data-act="mark" data-team="${t.id}" class="${st !== undefined ? 'on' : ''}"><span class="swatch" style="background:${t.color}"></span> ${esc(t.name)}${st !== undefined ? ` <b>+${ZOOM_POINTS[st]}</b>` : ''}</button>`;
      })
      .join('')}</div><p class="muted">화이트보드로 맞힌 팀을 모두 누르세요(+${pts}점, 다시 누르면 해제). 맞힌 팀이 있으면 Space로 정답 공개, 없으면 다음 단계로 넘어갑니다.</p>`;
  }

  function marksHtml(s: AppState, g: LiveGame): string {
    const marked = g.marks[g.index] ?? [];
    return `<div class="marks">${activeTeams(s)
      .map((t) => `<button data-act="mark" data-team="${t.id}" class="${marked.includes(t.id) ? 'on' : ''}"><span class="swatch" style="background:${t.color}"></span> ${esc(t.name)}</button>`)
      .join('')}</div><p class="muted">정답 팀을 눌러 체크하세요. 다시 누르면 해제됩니다.</p>`;
  }

  const controls = (g: LiveGame, extra = '') => `
    <div class="row">
      ${timerHtml(g.timer, 'host-timer')}
      ${g.timer ? `<button data-act="timer">타이머 시작/정지 <kbd>T</kbd></button>${plusMinus}` : ''}
      ${extra}
      <button data-act="gameNext" class="primary">다음 <kbd>Space</kbd></button>
    </div>`;

  function gamePanel(s: AppState): string {
    const g = s.live.game;
    const v = voyageOf(s.phase);
    if (!g || g.voyage !== v || !s.phase.startsWith('voyage')) return '';
    const count = questionCount(s, g.voyage);
    if (g.voyage !== 'voyage2' && count === 0)
      return `<p class="alert">이 게임에 등록된 문제가 없습니다. 이 브라우저에 저장된 문제 목록이 비어 있습니다.</p>
        <button data-act="defaultQuestions" class="primary">기본 문제 파일(data/questions.json) 불러오기</button>`;
    // 게임 끝: 결과 입력·확정은 진행 탭 아래(host.ts가 resultPanel을 붙인다)에서 바로
    if (g.step === 'done') return `<div class="game"><p>게임이 끝났습니다. 아래 순위를 확인하고 결과를 확정하세요.${g.voyage === 'voyage4' ? ' OX 생존자 수는 팀별로 입력합니다.' : ''}</p></div>`;
    if (g.step === 'ready' && g.voyage !== 'voyage2') return `<div class="game"><h3>규칙 안내 <span class="muted">스크린에 표시 중</span></h3><ul class="rules">${rulesHtml(s, g.voyage)}</ul><p>Space를 누르면 1번 문제를 시작합니다.</p>${controls(g)}</div>`;

    const head = (label: string) => `<h3>문제 ${g.index + 1} / ${count} <span class="muted">${label}</span></h3>`;
    switch (g.voyage) {
      case 'voyage1': {
        const q = s.questions.zoom[g.index];
        const label = g.step === 'reveal' ? '정답 공개됨' : `${ZOOM_STAGE_NAMES[g.stage]} 단계 (${ZOOM_POINTS[g.stage]}점)`;
        const nextHint = g.step === 'reveal' ? '다음 문제' : zoomAnswered(g) ? '다음: 정답 공개' : g.stage < 2 ? `다음: ${ZOOM_STAGE_NAMES[g.stage + 1]} 단계 (아무도 못 맞힘)` : '다음: 정답 공개 (아무도 못 맞힘)';
        return `<div class="game">${head(label)}
          <p>정답: <strong class="gold">${esc(q.answer)}</strong> <span class="muted">Space → ${nextHint}</span></p>
          ${controls(g, `<button data-act="reveal" ${g.step === 'reveal' ? 'disabled' : ''}>정답 공개 <kbd>R</kbd></button>`)}
          ${zoomMarksHtml(s, g)}</div>`;
      }
      case 'voyage3': {
        const q = s.questions.song[g.index];
        const revealed = g.step === 'reveal';
        // 듣기 길이 버튼 10개 (0.1~1.0초). 마지막으로 들려준 길이는 강조
        const clips = SONG_CLIPS.map(
          (sec, i) => `<button data-act="clip" data-sec="${sec}" class="${g.clip?.sec === sec ? 'on' : ''}" ${revealed ? 'disabled' : ''}>${sec.toFixed(1)}초 <kbd>${(i + 1) % 10}</kbd></button>`,
        ).join('');
        return `<div class="game">${head(revealed ? '정답 공개됨' : g.clip ? `마지막 ${g.clip.sec.toFixed(1)}초 들려줌` : '아직 안 들려줌')}
          <p>정답: <strong class="gold">${esc(q.answer)}</strong> <span class="muted">${esc(q.audio)} · 시작 ${q.start}초 · 하이라이트 ${q.highlight}초</span></p>
          <div class="row clips">${clips}</div>
          ${controls(g, `<button data-act="replay">${revealed ? '하이라이트 다시' : '마지막 길이 다시'} <kbd>P</kbd></button><button data-act="reveal" ${revealed ? 'disabled' : ''}>정답 공개 <kbd>R</kbd></button>`)}
          <p class="muted">타이머는 자동으로 돌지 않습니다. 팀이 상의할 때 T로 시작·정지하세요. 다음 문제로 넘어가면 다시 처음 길이로 준비됩니다.</p>
          ${revealed ? marksHtml(s, g) : ''}</div>`;
      }
      case 'voyage4': {
        const q = g.revival ? s.questions.oxRevival[0] : s.questions.ox[g.index];
        const canRevive = !g.revivalUsed && g.index + 1 >= REVIVAL_AFTER && g.step === 'reveal' && s.questions.oxRevival.length > 0;
        return `<div class="game">${g.revival ? '<h3>패자부활 문제</h3>' : head(g.step === 'reveal' ? '정답 공개됨' : '')}
          <p>${esc(q.text)} → 정답 <strong class="gold">${q.answer}</strong>${q.note ? ` <span class="muted">(${esc(q.note)})</span>` : ''}</p>
          ${controls(g, `<button data-act="reveal" ${g.step === 'reveal' ? 'disabled' : ''}>정답 공개 <kbd>R</kbd></button>
            <button data-act="revival" ${canRevive ? '' : 'disabled'}>패자부활 (1회)</button>`)}
          <p class="muted">생존자 수는 게임이 끝난 뒤 결과 입력 탭에 팀별로 입력합니다.</p></div>`;
      }
      case 'voyage2': {
        const scores = s.games.voyage2.scores;
        if (g.step === 'ready') {
          const left = activeTeams(s).filter((t) => scores[t.id] === undefined);
          // 기본은 솥 추첨(D69). 팀이 자리를 비웠을 때 등을 위해 직접 고르기는 접어 둔다
          return `<div class="game">${g.index === 0 ? `<h3>규칙 안내 <span class="muted">스크린에 표시 중</span></h3><ul class="rules">${rulesHtml(s, 'voyage2')}</ul>` : ''}<h3>다음 팀 (남은 ${left.length}팀)</h3>
            <button data-act="gameNext" class="primary">${left.length > 1 ? '키르케의 솥으로 팀 뽑기' : `${esc(left[0]?.name ?? '')} 차례 시작`} <kbd>Space</kbd></button>
            <details class="manual-pick"><summary>팀 직접 고르기 (예비)</summary>
            <div class="marks">${left.map((t) => `<button data-act="turn" data-team="${t.id}"><span class="swatch" style="background:${t.color}"></span> ${esc(t.name)}</button>`).join('')}</div></details>
            <p class="muted">끝난 팀: ${activeTeams(s)
              .filter((t) => scores[t.id] !== undefined)
              .map((t) => `${esc(t.name)} ${scores[t.id]}개`)
              .join(', ') || '없음'}</p></div>`;
        }
        if (g.step === 'draw') {
          return `<div class="game"><h3>키르케의 솥 추첨 · 당첨 <span class="gold">${esc(teamName(s, g.teamId!))}</span></h3>
            <p>스크린에서 거품이 하나씩 터지고 마지막 거품에서 팀 이름이 드러납니다. 연출 중 Space는 연출만 끝냅니다.</p>
            <button data-act="gameNext" class="primary">분야 고르기로 <kbd>Space</kbd></button>
            <button data-act="unpick">추첨 취소</button></div>`;
        }
        if (g.step === 'pick') {
          const open = openCategories(s.questions.charades, g.picks ?? {}, g.usedWords);
          return `<div class="game"><h3>${esc(teamName(s, g.teamId!))} · 분야를 고르세요 (선착순)</h3>
            <div class="marks">${open.map((c) => `<button data-act="pickCategory" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
            <p class="muted">고른 분야는 다른 팀이 고를 수 없습니다. 스크린에 분야판이 떠 있습니다.</p>
            <button data-act="unpick">팀 다시 고르기</button></div>`;
        }
        const id = g.teamId!;
        return `<div class="game"><h3>${esc(teamName(s, id))}${g.category ? ` · ${esc(g.category)}` : ''} · 맞힌 ${scores[id] ?? 0}개 · 패스 ${g.passes[id] ?? 0}/${MAX_PASSES}</h3>
          <p>제시어: <strong class="gold big-word">${esc(g.word ?? '제시어를 다 썼습니다')}</strong></p>
          <div class="row">
            ${timerHtml(g.timer, 'host-timer')}
            <button data-act="timer">타이머 시작/정지 <kbd>T</kbd></button>${plusMinus}
            <button data-act="judge" data-kind="correct" class="primary">맞힘 <kbd>1</kbd></button>
            <button data-act="judge" data-kind="pass">패스 <kbd>2</kbd></button>
            <button data-act="judge" data-kind="invalid">무효 <kbd>3</kbd></button>
            <button data-act="undoCorrect">맞힘 −1 (정정)</button>
            <button data-act="gameNext">이 팀 끝내기 <kbd>Space</kbd></button>
          </div></div>`;
      }
    }
  }

  function eventPanel(s: AppState): string {
    const slot = slotOf(s.phase);
    if (!slot) return '';
    const r = slotResult(s, slot);
    if (!r) {
      const pending = s.events.pending?.slot === slot ? s.events.pending.teamId : null;
      const remaining = EVENT_IDS.filter((e) => !usedEvents(s).includes(e) && isAllowedInSlot(e, slot));
      const teams = activeTeams(s);
      const opts = (sel = '') => teams.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('') + sel;
      return `<div class="game">
        <p class="muted">${slotLabel(slot)} 이벤트 · 모든 팀이 추첨 대상입니다 (이미 나온 이벤트만 빠집니다)</p>
        ${pending ? `<h3>대상 팀: ${esc(teamName(s, pending))}</h3>` : ''}
        <div class="row">
          ${
            pending
              ? '<button data-act="roulette" class="primary big">조타륜 돌리기 <kbd>E</kbd></button>'
              : '<button data-act="roulette" class="primary big">팀 추첨 <kbd>E</kbd></button>'
          }
          <button data-act="skipSlot">이 이벤트 건너뛰기</button>
        </div>
        <details><summary>직접 지정 (비상용)</summary>
          <div class="row">
            <select id="man-event">${remaining.map((e) => `<option value="${e}">${EVENT_NAMES[e]}</option>`).join('')}</select>
            <select id="man-team">${opts()}</select>
            <select id="man-other"><option value="">상대 팀 (${EVENT_NAMES.pirates}·${EVENT_NAMES.crewSwap}·${EVENT_NAMES.calypso})</option>${opts()}</select>
            <button data-act="manualEvent">지정</button>
          </div>
        </details></div>`;
    }
    if (!r.eventId) return `<div class="game"><p>${slotLabel(slot)} 이벤트를 건너뛰었습니다.</p></div>`;
    const treasure = r.eventId === 'treasure';
    return `<div class="game">
      <h3>${EVENT_NAMES[r.eventId]} → ${esc(teamName(s, r.teamId!))}${r.otherId ? ` · 상대 ${esc(teamName(s, r.otherId))}` : ''}</h3>
      ${
        treasure
          ? r.success === null
            ? `<div class="row">${timerHtml(s.live.eventTimer, 'host-timer')}<button data-act="timer">장기자랑 타이머 <kbd>T</kbd></button>${plusMinus}
               <button data-act="treasure" data-ok="1" class="primary">미션 성공 (+4)</button><button data-act="treasure" data-ok="0">실패</button></div>`
            : `<p>${r.success ? '미션 성공' : '미션 실패'}</p>`
          : ''
      }
      ${r.eventId === 'crewSwap' ? '<p class="muted">두 팀이 팀원 1명씩 바꿉니다. 점수 변동은 없습니다.</p>' : ''}
      ${treasure && r.success === null ? '' : `<p><kbd>Space</kbd> ${s.live.eventScrollClosed === slot ? '다음 단계로' : '스크린 결과 두루마리 걷기 (순위판 금화 변화가 보입니다)'}</p>`}
      <p class="muted">잘못 뽑혔다면 되돌리기(Ctrl+Z) 후 다시 돌리세요.</p></div>`;
  }

  /** 이벤트 탭: 8슬롯 현황 */
  function eventsTab(s: AppState): string {
    const rows = Array.from({ length: SLOT_COUNT }, (_, i) => i + 1)
      .map((slot) => {
        const r = slotResult(s, slot);
        const text = !r ? '<span class="muted">대기</span>' : !r.eventId ? '건너뜀' : `${EVENT_NAMES[r.eventId]} → ${esc(teamName(s, r.teamId!))}${r.otherId ? ` / ${esc(teamName(s, r.otherId))}` : ''}${r.success === null || r.eventId !== 'treasure' ? '' : r.success ? ' (성공)' : ' (실패)'}`;
        return `<tr><td class="num">${slot}</td><td>${slotLabel(slot)}</td><td>${text}</td></tr>`;
      })
      .join('');
    const left = EVENT_IDS.filter((e) => !usedEvents(s).includes(e)).map((e) => EVENT_NAMES[e]);
    return `<section>
      <table class="grid"><thead><tr><th>슬롯</th><th>시점</th><th>결과</th></tr></thead><tbody>${rows}</tbody></table>
      <p>남은 이벤트: ${left.join(', ') || '없음'}</p>
      <p class="muted">칼립소의 거래는 7번 슬롯만 · 키코네스족의 약탈은 5·6번 슬롯만 · 헤르메스의 장난·포세이돈의 분노는 5번 슬롯부터 · 아테나의 가호는 시작 슬롯(1·3·5·7)만 · 룰렛은 진행 탭의 이벤트 단계에서 돌립니다</p>
      <button data-act="skipEvents">남은 이벤트 모두 건너뛰기</button>
    </section>`;
  }

  // ---------- 클릭 처리 ----------
  const acts: Record<string, (el: HTMLElement) => void> = {
    // 다음 버튼도 Space와 같이: 연출 중이면 연출만 끝낸다
    gameNext: () => skipEffect() || next(),
    reveal: () => reveal(),
    timer: () => toggleGameTimer(),
    board: () => toggleBoard(),
    replay: () => replaySong(),
    clip: (el) => playClip(Number(el.dataset.sec)),
    mark: (el) => {
      const id = Number(el.dataset.team);
      store.set((s) => {
        const g = s.live.game!;
        if (g.voyage === 'voyage1') {
          // 지금 단계 점수. 정답 공개 뒤에 늦게 누르면 공개한 그 단계 점수 (D65)
          const zoomMarks = toggleZoomMark(g.zoomMarks, g.index, id, g.stage);
          const scores = zoomScores(zoomMarks, activeTeams(s).map((t) => t.id));
          return { ...s, ...withScores(s, g.voyage, scores), live: { ...s.live, game: { ...g, zoomMarks } } };
        }
        const cur = g.marks[g.index] ?? [];
        const marks = { ...g.marks, [g.index]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
        const scores = scoresFromMarks(marks, activeTeams(s).map((t) => t.id));
        return { ...s, ...withScores(s, g.voyage, scores), live: { ...s.live, game: { ...g, marks } } };
      });
    },
    revival: () => patch((_, s) => ({ revival: true, revivalUsed: true, step: 'question', timer: running(gameMs(s, 'ox')) })),
    turn: (el) => chooseTeam(Number(el.dataset.team)),
    pickCategory: (el) => {
      const g = store.state.live.game!;
      startTurn(g.teamId!, el.dataset.cat!);
    },
    // 분야 고르기에서 팀을 잘못 눌렀을 때 되돌아가기
    // 추첨 중에 취소하면 남은 추첨 소리도 지운다
    unpick: () => {
      effectClear();
      patch(() => ({ step: 'ready', teamId: null, draw: null }));
    },
    addTime: (el) => addGameTime(Number(el.dataset.ms)),
    judge: (el) => judge(el.dataset.kind as 'correct' | 'pass' | 'invalid'),
    undoCorrect: () => {
      const id = game().teamId;
      if (id === null) return;
      store.set((s) => ({ ...s, ...withScores(s, 'voyage2', { ...s.games.voyage2.scores, [id]: Math.max(0, (s.games.voyage2.scores[id] ?? 0) - 1) }) }));
    },
    roulette: () => roulette(),
    // 선원 교류 미션: 팀 인정·취소 (금화가 움직이므로 로그·되돌리기 남김)
    missionTeam: (el) => {
      const id = Number(el.dataset.team);
      try {
        const was = store.state.live.mission?.teams.some((t) => t.id === id);
        const r = toggleMissionTeam(store.state, id);
        store.commit(`선원 교류 미션 ${was ? '취소' : '성공'}: ${teamName(store.state, id)}`, () => r.state, r.delta);
      } catch (e) {
        notify((e as Error).message);
      }
    },
    skipSlot: () => {
      const slot = slotOf(store.state.phase)!;
      store.commit(`이벤트 ${slot} 건너뛰기`, (s) => skipSlots(s, [slot]));
    },
    skipEvents: () => {
      if (!confirm('아직 진행하지 않은 이벤트를 모두 건너뛸까요?')) return;
      store.commit('남은 이벤트 모두 건너뛰기', (s) => skipSlots(s, Array.from({ length: SLOT_COUNT }, (_, i) => i + 1)));
    },
    manualEvent: () => {
      const slot = slotOf(store.state.phase)!;
      const e = (document.getElementById('man-event') as HTMLSelectElement).value as EventId;
      const team = Number((document.getElementById('man-team') as HTMLSelectElement).value);
      const otherRaw = (document.getElementById('man-other') as HTMLSelectElement).value;
      const other = NEEDS_OTHER_TEAM.has(e) ? Number(otherRaw) : null;
      if (!e) return;
      if (NEEDS_OTHER_TEAM.has(e) && (!other || other === team)) return notify('이 이벤트는 대상 팀과 다른 상대 팀이 필요합니다');
      const r = manualEvent(store.state, slot, e, team, other);
      store.commit(`${eventLogText(r.state, slot)} (직접 지정)`, () => withEventTimer(r.state, e), r.delta);
    },
    treasure: (el) => {
      const slot = slotOf(store.state.phase)!;
      const ok = el.dataset.ok === '1';
      const r = resolveTreasure(store.state, slot, ok);
      store.commit(`${EVENT_NAMES.treasure} ${ok ? '성공' : '실패'}: ${teamName(store.state, slotResult(store.state, slot)!.teamId!)}`, () => r.state, r.delta);
    },
  };

  /** 게임·이벤트 단축키. 처리했으면 true */
  function key(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    const s = store.state;
    if (k === ' ') return skipEffect() || next();
    if (k === 't') return toggleGameTimer(), true;
    if (k === 'r') return reveal(), true;
    if (k === 'e') return roulette(), true;
    if (k === 'd') return toggleBoard(), true;
    if (k === 'p' && s.live.game?.voyage === 'voyage3') return replaySong(), true;
    // 노래 퀴즈 문제 단계: 숫자 1~9, 0 = 0.1~1.0초 듣기
    const sec = clipForKey(k);
    if (sec !== null && s.live.game?.voyage === 'voyage3' && s.live.game.step === 'question') return playClip(sec), true;
    if (s.live.game?.voyage === 'voyage2' && s.live.game.step === 'turn' && ['1', '2', '3'].includes(k)) {
      judge(({ '1': 'correct', '2': 'pass', '3': 'invalid' } as const)[k as '1' | '2' | '3']);
      return true;
    }
    return false;
  }

  /** 진행 탭에 들어갈 게임·이벤트 영역 */
  /** 정비: 스크린에 쉬는 시간 안내와 5분 타이머 */
  const breakPanel = (s: AppState) => {
    if (s.phase !== 'maintenance') return '';
    const timer = `<div class="row">${timerHtml(s.live.eventTimer, 'host-timer')}<button data-act="timer">시작/정지 <kbd>T</kbd></button>${plusMinus}</div>`;
    const m = s.live.mission;
    if (!m) {
      return `<div class="game"><p>스크린에 쉬는 시간(${fmtSec(s.settings.times.break)}) 안내가 나와 있습니다.</p>${timer}
        <p><kbd>Space</kbd> 쉬는 시간을 마치고 선원 교류 미션 시작 (미션 타이머 ${fmtSec(s.settings.times.mission)}가 바로 돕니다)</p></div>`;
    }
    // 선원 교류 미션 (D66): 나온 선원의 팀을 누르면 예비금에서 금화. 서로 다른 팀만, 설정 인원까지
    const { count, reward } = s.settings.mission;
    const picked = new Map(m.teams.map((t) => [t.id, t.amount]));
    const full = m.teams.length >= count;
    const buttons = activeTeams(s)
      .map((t) => {
        const amount = picked.get(t.id);
        return `<button data-act="missionTeam" data-team="${t.id}" class="${amount !== undefined ? 'on' : ''}" ${full && amount === undefined ? 'disabled' : ''}><span class="swatch" style="background:${t.color}"></span> ${esc(t.name)}${amount !== undefined ? ` <b>+${amount}</b>` : ''}</button>`;
      })
      .join('');
    return `<div class="game"><h3>선원 교류 미션 <span class="muted">${m.teams.length}/${count}팀 · 예비금 ${s.ledger.reserve}개</span></h3>
      <p>${esc(s.settings.mission.text)}</p>${timer}
      <div class="marks">${buttons}</div>
      <p class="muted">나온 선원의 배를 누르면 드라크마 +${reward}(예비금에서). 서로 다른 배만 ${count}팀까지, 다시 누르면 취소. <kbd>Space</kbd> 이벤트 5로</p></div>`;
  };

  /** 승선: 오프닝 안내 (D35) */
  /** 오프닝은 저절로 넘어가지 않으므로(D36) 지금 컷과 다음 동작을 보여 준다 */
  /** 오프닝은 저절로 넘어가지 않으므로(D36) 지금 컷과 다음 동작을 보여 준다. 명단 컷에서는 팀 이름 입력과 타이머 (D51) */
  const boardingPanel = (s: AppState) => {
    if (s.phase !== 'boarding') return '';
    const names = ['승선 명단', '세계관', '항해 규칙', '항로 지도'];
    const c = openingCut(s.live.opening);
    const now = c < OPENING_CUTS ? `오프닝 ${c + 1}/${OPENING_CUTS} <b>${names[c]}</b> 설명 중. Space: ${c + 1 < OPENING_CUTS ? names[c + 1] : '승선 명화 컷신'}` : '오프닝 끝. Space: 다음 단계';
    if (c !== 0) return `<div class="game"><p>${now}</p></div>`;
    // 입력칸 id는 팀 관리 탭과 달라야 포커스 유지가 섞이지 않는다. 저장은 Enter·칸 벗어남(data-change="name")
    const inputs = activeTeams(s)
      .map((t) => `<label class="name-field"><span class="swatch" style="background:${t.color}"></span><input id="bname-${t.id}" maxlength="12" data-change="name" data-team="${t.id}" value="${esc(t.name)}" aria-label="${t.id}번 팀 이름"></label>`)
      .join('');
    return `<div class="game"><p>${now}</p>
      <h3>팀 이름 정하기</h3>
      <div class="row">${timerHtml(s.live.eventTimer, 'host-timer')}<button data-act="timer">시작/정지 <kbd>T</kbd></button>${plusMinus}</div>
      <p class="muted">팀이 정한 이름을 입력하고 Enter(또는 다음 칸으로 이동)를 누르면 스크린 명단에 바로 반영됩니다. 시간이 끝나도 자동으로 넘어가지 않습니다.</p>
      <div class="name-grid">${inputs}</div></div>`;
  };

  const runExtra = (s: AppState) => gamePanel(s) + eventPanel(s) + breakPanel(s) + boardingPanel(s);

  /**
   * 상품 공개 Space (D70, 정박 단계): 카드판 → 꼴찌 순위부터 한 묶음씩(두구두구 → 카드 뒤집힘) → 공통 상품.
   * 처리했으면 true, 다 끝났으면 false (다음 단계로)
   */
  function prizeStep(): boolean {
    const s = store.state;
    if (s.phase !== 'arrival') return false;
    const next = stepPrizeReveal(s, now());
    if (!next) return false;
    store.commit(next.live.prizeReveal!.shown === 0 ? '상품 공개 시작' : '상품 공개 다음', () => next);
    const group = prizeOrder(s)[next.live.prizeReveal!.shown - 1];
    if (!group) return true;
    // 두구두구: 1등은 끝 0.5초를 비워 정적, 심장박동 두 번. 카드가 뒤집힐 때 딩(1~3등은 폭죽, 1등은 환호까지)
    const ms = drumMs(group.rank);
    const flip = () => {
      playSfx('roulette', vol());
      if (group.rank <= 3) playSfx('firework', vol());
      if (group.rank === 1) playSfx('cheer', vol());
    };
    effectStart(ms, flip);
    stoppers.push(startDrumroll(vol(), group.rank === 1 ? ms - 500 : ms));
    if (group.rank === 1) [800, 2000].forEach((at) => later(() => playSfx('heartbeat', vol()), at));
    later(flip, ms);
    return true;
  }

  return { ensureGame, runExtra, eventsTab, acts, key, next, prizeStep, effectStart, effectClear, skipEffect, effectActive, later, bgmDuck: () => duck };
}
