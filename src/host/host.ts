// 진행자 창: 상태의 유일한 쓰기 주체. 변경 시 저장 + 스크린으로 전송
import { ledgerTotal, type VoyageId } from '../engine/ledger';
import { activeTeams, adjustTeam, advanceReveal, finishPayout, startMission, disbandTeam, rejoinTeam, resetProgress, setPayoutOverride, setTeamCount, slotResult, startReveal, teamName } from '../state/actions';
import { downloadBackup, parseBackup } from '../state/backup';
import { createInitialState, MAX_TEAMS } from '../state/initial';
import { nextPhase, PHASE_LABEL, slotOf, VOYAGE_INFO, voyageOf } from '../state/phases';
import { activeKey, isReal, MODE_KEY, REAL_KEY, Store } from '../state/store';
import { PHASES, type AppState, type PhaseId } from '../state/types';
import { openSync } from '../sync/channel';
import { detectSfxFiles, missingBgm, playSfx, setBgm, stopClip } from '../audio/audio';
import { BGM_LABEL, BGM_TRACKS, bgmFor, ISLAND_TRACKS, withFallback, type BgmTrack } from '../audio/bgm';
import { parseQuestions, type QuestionKind } from '../state/questions';
import { DEFAULT_ZOOM_FOCUS, gameMs, zoomBox, zoomStages, ZOOM_STAGE_NAMES } from '../games/logic';
import { DRUMROLL_MS, groupSchedule, type RevealGroup } from '../games/reveal';
import { DEFAULT_PRIZE_TABLE } from '../games/prizes';
import { newTimer, startTimer } from '../state/timer';
import { OPENING_CUTS, openingCut, skipOpening } from '../state/opening';
import { tickTimers } from '../screen/timerView';
import { cutsceneLength } from '../screen/cutscene';
import { gameControls } from './gameControls';
import { SCRIPT_SCENES, setScript } from './script';
import { missingFiles, preflightPaths } from './preflight';
import { arrivalPanel, checkPanel, emergencyPanel, revealPanel, esc, footer, header, logPanel, questionsPanel, resultPanel, runPanel, settingsPanel, tabs, teamsPanel, type HostUi, type Tab } from './panels';

export function startHost(root: HTMLElement) {
  // 저장본이 있는데 복구하지 못했으면(깨짐) 원본은 store.ts가 '-corrupt-' 키로 보관해 두고, 아래에서 진행자에게 알린다
  // 테스트/실제 모드마다 저장 칸이 따로다. 실제 모드만 결과 확정·초기화 때 백업 파일을 자동으로 내려받는다
  const real = isReal(localStorage);
  const key = activeKey(localStorage);
  const hadSaved = localStorage.getItem(key) !== null;
  const restored = Store.restore(localStorage, key);
  const store = restored ?? new Store(localStorage, createInitialState(), [], key);
  /** 자동 백업 다운로드: 테스트 모드에서는 파일이 쌓이지 않게 건너뜀 (수동 '백업 내보내기'는 그대로) */
  const autoBackup = (s: AppState, label: string) => {
    if (real) downloadBackup(s, label);
  };
  const sync = openSync();
  store.subscribe((s) => sync.publish(s));
  /** 스크린 창이 마지막으로 상태를 요청한 시각 (행사 전 점검의 연결 확인) */
  let screenSeenAt = 0;
  // 스크린이 시상대를 연 순간 (D64): 폭죽 소리를 몇 번 터뜨리고 환호(cheer.mp3가 있으면)를 낸다
  sync.onCue((cue) => {
    if (cue.kind !== 'podium') return;
    const vol = store.state.settings.bgmVolume;
    playSfx('cheer', vol);
    for (let i = 0; i < 8; i++) gc.later(() => playSfx('firework', vol), i * 600 + Math.random() * 250);
  });
  sync.onRequest(() => {
    screenSeenAt = Date.now();
    sync.publish(store.state);
  });
  sync.publish(store.state);

  const ui: HostUi = { tab: 'run', emergency: false, voyage: voyageOf(store.state.phase) ?? 'voyage1', drafts: {}, notice: '', pick: null, scriptOpen: true, dupHost: false, check: null };

  /** 화면 상단에 잠깐 띄우는 안내 (alert처럼 진행을 막지 않음) */
  let noticeTimer = 0;
  /** sticky면 5초 뒤에 지우지 않고 다음 안내가 올 때까지 둔다 (저장 상태가 깨졌다는 것처럼 놓치면 안 되는 안내) */
  function notify(msg: string, sticky = false) {
    ui.notice = msg;
    render();
    clearTimeout(noticeTimer);
    if (sticky) return;
    noticeTimer = window.setTimeout(() => {
      ui.notice = '';
      render();
    }, 5000);
  }

  // 이벤트 연출이 끝나면(또는 건너뛰면) BGM을 다시 맞춘다: 그때 결과 곡(폭풍·순풍)으로 바뀐다
  const gc = gameControls(store, sync, notify, () => syncBgm(store.state));

  // BGM은 상태에 맞춰 자동 전환 (S-03, S-04). 이벤트 추첨 연출 중에는 결과 곡을 미룬다
  /** 있는 섬별 곡 (D63). 확인 전이나 파일이 없으면 그 섬에서는 항해 곡(sailing) */
  const islandFiles = new Set<BgmTrack>();
  const syncBgm = (s: AppState) => {
    const b = bgmFor(s, gc.effectActive());
    // 이벤트 추첨 중에는 드럼롤·정적에 맞춰 낮춘다 (D68)
    setBgm(withFallback(b.track, (t) => islandFiles.has(t)), s.settings.bgmVolume * b.volume * gc.bgmDuck());
  };
  store.subscribe(syncBgm);
  syncBgm(store.state);
  detectSfxFiles();
  // 섬별 곡 파일이 있는지 한 번 확인하고 BGM을 다시 맞춘다
  missingFiles(ISLAND_TRACKS.map((t) => `assets/bgm/${t}.mp3`)).then((missing) => {
    for (const t of ISLAND_TRACKS) if (!missing.includes(`assets/bgm/${t}.mp3`)) islandFiles.add(t);
    syncBgm(store.state);
  });

  // 문제가 하나도 없으면 기본 문제 파일을 불러온다
  async function loadDefaultQuestions(force = false) {
    const q = store.state.questions;
    if (!force && (q.zoom.length || q.song.length || q.charades.length || q.ox.length)) return;
    try {
      const data = await (await fetch('data/questions.json')).json();
      store.commit('기본 문제 불러오기', (s) => ({ ...s, questions: { ...s.questions, ...data } }));
    } catch {
      notify('data/questions.json을 불러오지 못했습니다');
    }
  }

  /** 금화가 움직이기 전인지 (팀 수 변경 가능 여부) */

  // ---------- 렌더링 ----------

  function panel(s: AppState): string {
    switch (ui.tab) {
      case 'run':
        return runPanel(s, revealPanel(s) + (s.phase === 'setup' ? checkPanel(ui.check) : '') + gc.runExtra(s) + inlineResult(s) + (s.phase === 'arrival' || s.phase === 'end' ? arrivalPanel(s) : ''), ui.scriptOpen);
      case 'events':
        return gc.eventsTab(s);
      case 'questions':
        return questionsPanel(s, ui);
      case 'result':
        return resultPanel(s, ui);
      case 'teams':
        return teamsPanel(s);
      case 'log':
        return logPanel(s, store.canUndo);
      case 'settings':
        return settingsPanel(s, bgmStatus());
    }
  }

  /** 게임이 끝났고 아직 확정 전이면 진행 탭에 결과 입력·확정을 바로 붙인다 (탭을 옮기지 않고 집계) */
  function inlineResult(s: AppState): string {
    const g = s.live.game;
    const v = voyageOf(s.phase);
    if (!v || !s.phase.startsWith('voyage') || g?.voyage !== v || g.step !== 'done' || s.games[v].confirmed) return '';
    return `<div class="game">${resultPanel(s, { ...ui, voyage: v }, true)}</div>`;
  }

  /** BGM 파일 상태 (설정 탭) */
  function bgmStatus() {
    const items =
      BGM_TRACKS.map((t) => `<li class="${missingBgm.has(t) ? 'missing' : ''}">${BGM_LABEL[t]}: assets/bgm/${t}.mp3${missingBgm.has(t) ? ' (파일 없음)' : ''}</li>`).join('') +
      // 섬별 곡은 선택: 없으면 항해 곡으로 대신한다
      ISLAND_TRACKS.map((t) => `<li>${BGM_LABEL[t]}: assets/bgm/${t}.mp3${islandFiles.has(t) ? '' : ' (없음 → 항해 곡)'}</li>`).join('');
    return `<ul class="bgm-list">${items}</ul><p class="muted">파일을 public/assets/bgm에 넣고 다시 빌드하면 자동으로 재생됩니다. 효과음(금화·룰렛·뱃고동·추첨 딱·번개·정답)은 public/assets/sfx/coin.mp3, roulette.mp3, horn.mp3, tick.mp3, thunder.mp3, correct.mp3가 없으면 합성음으로 냅니다.</p>`;
  }

  function render() {
    const s = store.state;
    // 다시 그려도 입력 중인 칸의 포커스·커서를 유지
    const active = document.activeElement as HTMLInputElement | null;
    const focusId = active?.id;
    const caret = active?.selectionStart ?? null;

    root.innerHTML = `
      <div class="host ${ui.emergency ? 'with-emergency' : ''}">
        ${header(s, store.totalOk, store.saveFailed, ledgerTotal(s.ledger))}
        ${ui.dupHost ? '<div class="notice dup" role="alert">진행자 창이 이미 다른 탭에 열려 있습니다. 두 창이 저장을 서로 덮어쓰니 이 창을 닫으세요</div>' : ui.notice ? `<div class="notice" role="status">${esc(ui.notice)}</div>` : ''}
        ${tabs(ui)}
        <main class="panel">${panel(s)}</main>
        ${emergencyPanel(s, ui, store.canUndo)}
        ${footer(s, store.canUndo)}
      </div>`;

    if (focusId) {
      const el = document.getElementById(focusId) as HTMLInputElement | null;
      el?.focus();
      if (el && caret !== null && (el.type === 'text' || el.type === 'textarea')) el.setSelectionRange(caret, caret);
    }
    tickClock();
    paintPick();
  }

  /** 확대 위치 고르기: 원본 위 사각형(스크린에 보일 영역)과 미리보기를 ui.pick 값으로 칠한다 */
  function paintPick() {
    const box = root.querySelector<HTMLElement>('.zp-box');
    const img = root.querySelector<HTMLElement>('.zp-zoom');
    const val = root.querySelector<HTMLElement>('.zp-val');
    if (!ui.pick || !box || !img || !val) return;
    const f = ui.pick.focus;
    const b = zoomBox(f);
    const pct = (v: number) => `${v * 100}%`;
    Object.assign(box.style, { left: pct(b.left), top: pct(b.top), width: pct(b.size), height: pct(b.size) });
    // 스크린(gameViews)과 같은 방식으로 확대
    img.style.transformOrigin = `${pct(f.x)} ${pct(f.y)}`;
    img.style.transform = `scale(${f.scale})`;
    val.textContent = `${f.scale}배, 중심 ${f.x}, ${f.y}`;
  }

  /** 상단 바 경과 시간·예상 종료 시각 (설정의 행사 길이 기준, D50) */
  function tickClock() {
    const el = document.getElementById('clock');
    const start = store.state.startedAt;
    if (!el) return;
    if (!start) {
      el.textContent = '시작 전';
      return;
    }
    const sec = Math.floor((Date.now() - start) / 1000);
    const end = new Date(start + store.state.settings.sessionMin * 60 * 1000).toTimeString().slice(0, 5);
    el.textContent = `경과 ${Math.floor(sec / 60)}분 ${String(sec % 60).padStart(2, '0')}초 · 종료 예정 ${end}`;
  }
  setInterval(() => {
    tickClock();
    tickTimers(root);
  }, 250);

  // ---------- 조작 ----------

  function goTo(p: PhaseId) {
    if (p === store.state.phase) return;
    // 장기자랑(파이아케스의 연회)을 판정하지 않고 떠나면 금화가 영영 반영되지 않는다
    const slot = slotOf(store.state.phase);
    const r = slot ? slotResult(store.state, slot) : undefined;
    if (r?.eventId === 'treasure' && r.success === null && !confirm('장기자랑 성공/실패를 아직 누르지 않았습니다.\n넘어가면 드라크마가 반영되지 않습니다. 그래도 넘어갈까요?')) return;
    stopClip();
    // 배 전진을 기다리던 중에 단계를 옮기면 스크린이 배를 새 자리로 보내도록 전진 신호를 먼저 보낸다
    if (store.state.live.payoutPending) sync.cue({ kind: 'payout', voyage: store.state.live.payoutPending });
    // 이전 단계 연출(룰렛 효과음 예약 등)은 버리고, 새 단계 컷신 길이를 기록한다 (첫 Space는 컷신만 끝냄)
    gc.effectClear();
    gc.effectStart(p === 'boarding' ? 0 : cutsceneLength(p));
    if (p === 'departure' || p.startsWith('voyage')) playSfx('horn', store.state.settings.bgmVolume);
    store.commit(`단계 이동: ${PHASE_LABEL[p]}`, (s) =>
      gc.ensureGame({
        ...s,
        phase: p,
        startedAt: s.startedAt ?? (p === 'setup' ? null : Date.now()),
        // 정비에 들어가면 쉬는 시간 타이머를, 승선에 들어가면 팀 이름 정하기 타이머를 바로 시작한다 (D51 → D63 자동 시작).
        // 두 단계를 떠나면 지운다
        live: {
          ...s.live,
          eventTimer:
            p === 'maintenance'
              ? startTimer(newTimer(gameMs(s, 'break')), Date.now())
              : p === 'boarding'
                ? startTimer(newTimer(gameMs(s, 'naming')), Date.now())
                : s.phase === 'maintenance' || s.phase === 'boarding'
                  ? null
                  : s.live.eventTimer,
          // 승선에 들어가면 오프닝 첫 컷부터 (D35)
          opening: p === 'boarding' ? { cut: 0, at: Date.now() } : null,
          // 발표 도중 단계를 옮기면 발표를 닫는다 (스크린에 발표 화면이 남지 않게)
          reveal: null,
          payoutPending: null,
          eventScrollClosed: null,
          mission: null,
          // 항해 일지는 새 단계에서 꺼진 채 시작하고, 게임이 시작되면 켜진다 (진행자가 D로 언제든 켜고 끔)
          logbook: false,
        },
      }),
    );
    const v = voyageOf(p);
    if (v) ui.voyage = v;
  }

  /** 초기화 공통: 현재 상태를 백업 파일로 받은 뒤 바꾼다 (되돌리기 기록도 비워짐) */
  function resetWith(next: AppState) {
    autoBackup(store.state, '초기화전');
    stopClip();
    store.replace(next);
    ui.drafts = {};
    ui.pick = null;
    ui.tab = 'run';
    notify(real ? '초기화했습니다. 되살리려면 받은 백업 파일을 로그 탭의 백업 불러오기로 넣으세요' : '테스트 진행을 초기화했습니다');
  }

  function confirmResult(v: VoyageId) {
    if (!confirm(`${VOYAGE_INFO[v].game} 결과를 확정할까요? 스크린에 바로 반영됩니다.`)) return;
    // 금화는 지금 움직이고, 스크린은 결과 발표 화면을 띄운다 (D55). 진행 탭에서 Space로 한 묶음씩 공개
    const r = startReveal(store.state, v);
    ui.tab = 'run';
    store.commit(`${VOYAGE_INFO[v].game} 결과 확정`, () => r.state, r.delta);
    autoBackup(store.state, v); // L-03 자동 백업 (실제 모드만)
  }

  /** 결과 발표 Space: 다음 묶음 공개. 다 보여 줬으면 발표를 닫고 스크린이 바다에서 배를 전진시키게 한다 */
  function stepReveal() {
    const rv = store.state.live.reveal!;
    // 준비 → 발표 시작, 다 보여 줬으면 → 발표 닫기(배는 아직 제자리, payoutPending). 그 사이 묶음마다 효과음
    if (rv.started !== false && rv.shown < rv.groups.length) revealSfx(rv.groups[rv.shown], rv.shown === rv.groups.length - 1);
    store.set(advanceReveal);
  }

  /** 발표를 닫은 뒤 Space: 배 전진·순위판 재정렬 (D64). 스크린이 이전 순위판을 붙잡고 연출을 시작하도록 신호를 먼저 보낸다 */
  function stepPayout() {
    sync.cue({ kind: 'payout', voyage: store.state.live.payoutPending });
    store.set(finishPayout);
  }

  /** 스크린 금화 착지 박자에 맞춘 효과음 (시간표는 games/reveal.ts 하나를 같이 쓴다) */
  function revealSfx(g: RevealGroup, last: boolean) {
    const vol = store.state.settings.bgmVolume;
    // 연출 효과음 예약에 함께 넣어, 발표 도중 단계를 옮기거나 되돌리면 남은 소리를 취소한다
    const at = (ms: number, sfx: Parameters<typeof playSfx>[0]) => gc.later(() => playSfx(sfx, vol), ms);
    const sch = groupSchedule(g, last);
    if (last) {
      for (let t = 0; t < DRUMROLL_MS; t += 160) at(t, 'tick');
      at(sch.unveilAt, 'roulette');
    }
    // 동점 팀 금화가 같은 순간에 떨어지면 소리는 한 번만
    for (const t of new Set(sch.teams.flatMap((x) => [...x.landings, ...x.athenaLandings]))) at(t, 'coin');
  }

  function adjust(teamId: number, sign: number) {
    const name = teamName(store.state, teamId);
    const amount = Number(prompt(`${name} 금화를 몇 개 ${sign > 0 ? '더할까요' : '뺄까요'}?`, '1'));
    if (!Number.isInteger(amount) || amount <= 0) return;
    const reason = prompt('사유를 입력하세요 (필수)')?.trim();
    if (!reason) return alert('사유가 없으면 수정하지 않습니다');
    const before = store.state.ledger.coins[teamId];
    const next = adjustTeam(store.state, teamId, sign * amount);
    const moved = next.ledger.coins[teamId] - before;
    if (moved === 0) return alert('예비금 또는 팀 금화가 부족해 바꿀 수 없습니다');
    store.commit(`직접 수정: ${name} ${moved > 0 ? '+' : ''}${moved} (사유: ${reason})`, () => next, { [teamId]: moved });
  }

  const acts: Record<string, (el: HTMLElement, e?: MouseEvent) => void> = {
    ...gc.acts,
    savePayout: (el) => {
      const pool = Number(el.dataset.pool);
      const table = [...document.querySelectorAll<HTMLInputElement>(`[id^="po-${pool}-"]`)].map((i) => Number(i.value.trim()));
      try {
        const next = setPayoutOverride(store.state, pool, table);
        store.commit(`지급표 수정: 풀 ${pool} → ${table.join(', ')}`, () => next);
      } catch (e) {
        notify((e as Error).message);
      }
    },
    resetPayout: (el) => {
      const pool = Number(el.dataset.pool);
      store.commit(`지급표 기본값으로: 풀 ${pool}`, (s) => setPayoutOverride(s, pool, null));
    },
    replayArrival: () => sync.cue({ kind: 'arrival' }),
    saveQuestions: (el) => {
      const kind = el.dataset.kind as QuestionKind;
      const text = ui.drafts[kind];
      if (text === undefined) return;
      try {
        const list = parseQuestions(kind, text);
        store.commit(`문제 저장: ${el.dataset.label} ${list.length}개`, (s) => ({ ...s, questions: { ...s.questions, [kind]: list } }));
        delete ui.drafts[kind];
        render();
      } catch (e) {
        notify((e as Error).message);
      }
    },
    pickZoom: (el) => {
      // 문제 번호 버튼은 어려움 단계부터, 단계 버튼은 같은 문제의 그 단계를 연다
      const index = Number(el.dataset.index);
      const stage = Number(el.dataset.stage ?? 0);
      ui.pick = { index, stage, focus: zoomStages(store.state.questions.zoom[index])[stage] };
      render();
    },
    pickPoint: (el, e) => {
      // 클릭 지점을 사진 틀 기준 0~1로 (소수 둘째 자리)
      const r = el.getBoundingClientRect();
      const at = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
      ui.pick!.focus = { ...ui.pick!.focus, x: at((e!.clientX - r.left) / r.width), y: at((e!.clientY - r.top) / r.height) };
      paintPick();
    },
    resetZoom: () => {
      // 어려움은 중앙 4배, 보통·쉬움은 어려움 위치에서 배율만 줄인 자동 값으로
      const { index, stage } = ui.pick!;
      const q = store.state.questions.zoom[index];
      ui.pick!.focus = stage === 0 ? DEFAULT_ZOOM_FOCUS : zoomStages({ ...q, focus2: undefined, focus3: undefined })[stage];
      paintPick();
    },
    applyZoom: () => {
      // 글상자에 저장 안 한 수정이 있으면 덮어쓰지 않도록 먼저 저장하게 한다
      if (ui.drafts.zoom !== undefined) return notify('확대 사진 퀴즈 글상자에 저장하지 않은 수정이 있습니다. 먼저 저장하세요');
      const { index, stage, focus } = ui.pick!;
      const key = (['focus', 'focus2', 'focus3'] as const)[stage];
      store.commit(`확대 위치 저장: ${index + 1}번 ${ZOOM_STAGE_NAMES[stage]} (${focus.x}, ${focus.y}, ${focus.scale}배)`, (s) => ({
        ...s,
        questions: { ...s.questions, zoom: s.questions.zoom.map((q, i) => (i === index ? { ...q, [key]: focus } : q)) },
      }));
    },
    defaultQuestions: () => {
      if (confirm('등록한 문제를 모두 기본 문제 파일(data/questions.json)로 바꿀까요?')) loadDefaultQuestions(true);
    },
    tab: (el) => {
      ui.tab = el.dataset.tab as Tab;
      render();
    },
    next: () => {
      const s = store.state;
      if (s.live.reveal) return stepReveal();
      if (s.live.payoutPending) return stepPayout();
      // 컷신·추첨 연출이 도는 중이면 첫 Space(다음)는 연출만 끝낸다.
      // 게임 중이면 다음 문제·단계로 (버튼도 Space와 똑같이: 문제 진행 중 눌러도 게임을 건너뛰지 않음)
      if (gc.skipEffect() || gc.next()) return;
      // 정비: 쉬는 시간을 마치면 선원 교류 미션 (D66), 미션 중이면 다음 단계로
      if (s.phase === 'maintenance' && !s.live.mission) return store.commit('선원 교류 미션 시작', (x) => startMission(x, Date.now()));
      // 이벤트 결과 두루마리는 진행자가 걷는다 (D64): 첫 Space는 걷기(순위판 금화 변화가 보임), 다음 Space는 다음 단계
      const slot = slotOf(s.phase);
      const r = slot ? slotResult(s, slot) : undefined;
      if (slot && r && !(r.eventId === 'treasure' && r.success === null) && s.live.eventScrollClosed !== slot) {
        return store.set((x) => ({ ...x, live: { ...x.live, eventScrollClosed: slot } }));
      }
      // 오프닝이 도는 중이면 Space(다음)는 다음 컷으로 넘긴다 (D35). 마지막 컷 뒤에는 승선 명화 컷신이 돈다
      if (s.phase === 'boarding' && openingCut(s.live.opening) < OPENING_CUTS) {
        store.set((x) => ({ ...x, live: { ...x.live, opening: skipOpening(x.live.opening!, Date.now()) } }));
        if (openingCut(store.state.live.opening) >= OPENING_CUTS) gc.effectStart(cutsceneLength('boarding'));
        return;
      }
      // 정박: 시상대 뒤 상품 공개 (D70). 다 공개하면 다음 단계(종료)로
      if (gc.prizeStep()) return;
      // 몸으로 말해요를 아직 안 한 팀이 있는데 넘어가면 그 팀은 0개로 끝난다
      const g = s.live.game;
      if (s.phase === 'voyage2' && g?.voyage === 'voyage2' && g.step !== 'done') {
        const left = activeTeams(s).filter((t) => s.games.voyage2.scores[t.id] === undefined).length;
        if (left > 0 && !confirm(`몸으로 말해요를 아직 안 한 팀이 ${left}팀 있습니다. 다음 단계로 넘어갈까요?`)) return;
      }
      goTo(nextPhase(s.phase));
    },
    prev: () => goTo(PHASES[Math.max(PHASES.indexOf(store.state.phase) - 1, 0)]),
    voyage: (el) => {
      ui.voyage = el.dataset.voyage as VoyageId;
      render();
    },
    // 진행 탭의 결과 확정은 버튼의 data-voyage, 결과 입력 탭은 고른 구간
    confirm: (el) => confirmResult((el.dataset.voyage as VoyageId | undefined) ?? ui.voyage),
    adjust: (el) => adjust(Number(el.dataset.team), Number(el.dataset.sign)),
    // 해체한 팀 다시 참가 (D48): 금화 0개에서 시작
    rejoin: (el) => {
      const id = Number(el.dataset.team);
      store.commit(`팀 다시 참가: ${teamName(store.state, id)}`, (x) => rejoinTeam(x, id));
    },
    // 되돌리면 되돌린 장면의 남은 효과음(룰렛·발표 금화 소리)도 취소한다
    undo: () => {
      gc.effectClear();
      store.undo();
    },
    export: () => downloadBackup(store.state, 'manual'),
    exportQuestions: () => {
      // 글상자에 저장 안 한 수정은 파일에 안 들어가므로 먼저 저장하게 한다
      if (Object.keys(ui.drafts).length) return notify('저장하지 않은 문제 수정이 있습니다. 먼저 저장하세요');
      // data/questions.json과 같은 형식. public/data/에 덮어쓰고 빌드하면 기본 문제가 된다
      const url = URL.createObjectURL(new Blob([JSON.stringify(store.state.questions, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'questions.json' }).click();
      URL.revokeObjectURL(url);
    },
    script: () => {
      ui.scriptOpen = !ui.scriptOpen;
      render();
    },
    // 행사 전 점검: 파일 존재(HEAD 요청)와 스크린 연결(ping을 보내 스크린이 상태를 다시 요청하는지)을 함께 본다
    check: async () => {
      ui.check = { running: true, total: 0, missing: [], screen: false };
      render();
      const pingAt = Date.now();
      sync.cue({ kind: 'ping' });
      const paths = preflightPaths(store.state);
      const [missing] = await Promise.all([missingFiles(paths), new Promise((r) => setTimeout(r, 800))]);
      ui.check = { running: false, total: paths.length, missing, screen: screenSeenAt >= pingAt };
      render();
    },
    emergency: () => {
      ui.emergency = !ui.emergency;
      render();
    },
    bgm: () => store.set((s) => ({ ...s, settings: { ...s.settings, bgmOn: !s.settings.bgmOn } })),
    startReal: () => {
      // 실제 칸에 기록이 있으면 이어하기 / 새로 시작(기존 기록은 백업 파일로 먼저 받음)을 고른다
      const savedReal = Store.restore(localStorage, REAL_KEY);
      const resume = savedReal !== null && confirm('실제 진행 기록이 이미 있습니다.\n확인: 이어서 진행\n취소: 새로 시작할지 고르기');
      if (!resume) {
        if (savedReal) {
          if (!confirm('실제 진행을 새로 시작할까요?\n기존 실제 기록은 백업 파일로 먼저 내려받습니다.')) return;
          downloadBackup(savedReal.state, '실제-새로시작전');
        } else if (!confirm('실제 진행을 시작할까요?\n지금 팀·문제·설정·지급표·대본을 가져가고 금화·로그는 처음부터 시작합니다.\n테스트 기록은 따로 보관됩니다.')) return;
        // 새 실제 칸: 진행 초기화와 같은 규칙으로 테스트 상태에서 만든다 (생성자가 바로 저장)
        new Store(localStorage, resetProgress(store.state), [], REAL_KEY);
      }
      localStorage.setItem(MODE_KEY, 'real');
      location.reload();
    },
    toTest: () => {
      if (!confirm('테스트 모드로 바꿀까요?\n실제 진행 기록은 그대로 보관되고, 다시 실제 진행 시작을 누르면 이어서 할 수 있습니다.')) return;
      localStorage.removeItem(MODE_KEY);
      location.reload();
    },
    resetProgress: () => {
      if (!confirm(`금화·이벤트·게임 결과·로그를 모두 지우고 처음(설정 단계)으로 돌아갈까요?\n팀 이름·인원, 문제, 설정, 지급표는 유지됩니다.${real ? '\n지금 상태는 백업 파일로 먼저 저장합니다.' : ''}`)) return;
      resetWith(resetProgress(store.state));
    },
    resetAll: () => {
      if (!confirm(`처음 실행한 상태로 모두 되돌릴까요?\n팀 이름·문제·설정·지급표까지 기본값이 되고, 문제는 data/questions.json에서 다시 불러옵니다.${real ? '\n지금 상태는 백업 파일로 먼저 저장합니다.' : ''}`)) return;
      resetWith(createInitialState());
      loadDefaultQuestions(true);
    },
  };

  /** 입력 중 값 (로그 없이 저장) */
  const inputs: Record<string, (el: HTMLInputElement) => void> = {
    pickScale: (el) => {
      ui.pick!.focus = { ...ui.pick!.focus, scale: Number(el.value) };
      paintPick();
    },
    draft: (el) => {
      ui.drafts[el.dataset.kind as QuestionKind] = el.value;
    },
    score: (el) => {
      const id = Number(el.dataset.team);
      const v = (el.dataset.voyage as VoyageId | undefined) ?? ui.voyage;
      let n = Math.max(0, Math.floor(Number(el.value.replace(/\D/g, '')) || 0));
      // OX 생존자 수는 팀 인원을 넘을 수 없다 (넘으면 생존율이 100%를 넘어 순위가 틀어진다)
      const members = store.state.teams.find((t) => t.id === id)?.members ?? n;
      if (v === 'voyage4' && n > members) {
        n = members;
        el.value = String(n);
        alert(`팀 인원이 ${members}명이라 생존자 수를 ${members}명으로 맞췄습니다`);
      }
      store.set((s) => {
        const scores = { ...s.games[v].scores };
        if (el.value.trim() === '') delete scores[id];
        else scores[id] = n;
        return { ...s, games: { ...s.games, [v]: { ...s.games[v], scores } } };
      });
    },
    members: (el) => {
      const id = Number(el.dataset.team);
      const n = Math.max(1, Number(el.value.replace(/\D/g, '')) || 1);
      store.set((s) => ({ ...s, teams: s.teams.map((t) => (t.id === id ? { ...t, members: n } : t)) }));
    },
  };

  /** select·checkbox·file 변경 */
  const changes: Record<string, (el: HTMLInputElement) => void> = {
    // 팀 이름은 입력이 끝났을 때(Enter·칸 벗어남) 저장한다. 글자마다 저장하면 화면을 다시 그리면서 한글 조합(받침)이 끊긴다
    name: (el) => {
      const id = Number(el.dataset.team);
      store.set((s) => ({ ...s, teams: s.teams.map((t) => (t.id === id ? { ...t, name: el.value.trim() || `${id}호선` } : t)) }));
    },
    volume: (el) => store.set((s) => ({ ...s, settings: { ...s.settings, bgmVolume: Number(el.value) } })),
    singleScreen: (el) => {
      store.commit(`단일 화면 모드 ${el.checked ? '켬' : '끔'}`, (s) => ({ ...s, settings: { ...s.settings, singleScreen: el.checked } }));
      location.reload();
    },
    // 게임 시간·문제 수·행사 시간 (D50). 범위를 벗어난 값은 가까운 값으로 맞춘다
    setTime: (el) => {
      const k = el.dataset.key as keyof AppState['settings']['times'];
      const v = Math.min(1800, Math.max(5, Math.round(Number(el.value) || 0)));
      store.commit(`게임 시간 변경: ${el.closest('label')?.textContent?.trim().split(' (')[0]} ${v}초`, (s) => ({ ...s, settings: { ...s.settings, times: { ...s.settings.times, [k]: v } } }));
    },
    setCount: (el) => {
      const k = el.dataset.key as keyof AppState['settings']['counts'];
      const v = Math.max(1, Math.round(Number(el.value) || 1));
      store.commit(`문제 수 변경: ${k} ${v}문제`, (s) => ({ ...s, settings: { ...s.settings, counts: { ...s.settings.counts, [k]: v } } }));
    },
    sessionMin: (el) => {
      const v = Math.min(600, Math.max(10, Math.round(Number(el.value) || 120)));
      store.commit(`행사 길이 변경: ${v}분`, (s) => ({ ...s, settings: { ...s.settings, sessionMin: v } }));
    },
    jump: (el) => goTo(el.value as PhaseId),
    // 선원 교류 미션 설정 (D66): 문구, 인정하는 팀 수(1~MAX_TEAMS), 보상(1~5)
    missionSetting: (el) => {
      const k = el.dataset.key as keyof AppState['settings']['mission'];
      const v = k === 'text' ? el.value.trim() || '다른 배 선원들에게 자기소개할 선원, 선착순 3명!' : Math.min(k === 'count' ? MAX_TEAMS : 5, Math.max(1, Math.round(Number(el.value) || 1)));
      store.commit(`미션 설정 변경: ${k} ${v}`, (s) => ({ ...s, settings: { ...s.settings, mission: { ...s.settings.mission, [k]: v } } }));
    },
    // 상품 풀 표 (D70): 시상대·상품 공개·종료 대본에 쓰인다. 비우면 기본 표로
    prizeTable: (el) => {
      const v = el.value.trim() || DEFAULT_PRIZE_TABLE;
      store.commit('상품 풀 표 변경', (s) => ({ ...s, settings: { ...s.settings, prizeTable: v } }));
    },
    // 진행자 대본 (설정 탭): 비우거나 기본과 같으면 기본 대본으로
    script: (el) => {
      const key = el.dataset.key!;
      const label = SCRIPT_SCENES.find((x) => x.key === key)?.label ?? key;
      store.commit(`대본 수정: ${label}`, (s) => setScript(s, key, el.value));
    },
    teamCount: (el) => {
      try {
        store.commit(`팀 수 변경: ${el.value}팀`, (s) => setTeamCount(s, Number(el.value)));
      } catch (e) {
        alert((e as Error).message);
        render();
      }
    },
    disband: (el) => {
      const from = Number(el.dataset.team);
      if (!el.value) return;
      const into = el.value === 'reserve' ? 'reserve' : Number(el.value);
      const s = store.state;
      // 마이너스 팀을 예비금으로 해체하는 등 막힌 경우는 확인 창 전에 이유를 알려 준다
      try {
        disbandTeam(s, from, into);
      } catch (e) {
        alert((e as Error).message);
        return render();
      }
      const where = into === 'reserve' ? '예비금' : teamName(s, into);
      if (!confirm(`${teamName(s, from)}을(를) 해체하고 금화 ${s.ledger.coins[from]}개를 ${where}(으)로 옮길까요?`)) return render();
      const moved = s.ledger.coins[from];
      store.commit(`팀 해체: ${teamName(s, from)} → ${where}`, (x) => disbandTeam(x, from, into), into === 'reserve' ? { [from]: -moved } : { [from]: -moved, [into]: moved });
    },
    import: async (el) => {
      const file = el.files?.[0];
      if (!file) return;
      try {
        const state = parseBackup(await file.text());
        if (!confirm(`${file.name}으로 현재 상태를 덮어쓸까요?`)) return;
        store.replace(state);
        store.commit(`백업 불러오기: ${file.name}`, (s) => s);
      } catch (e) {
        alert(`불러오지 못했습니다: ${(e as Error).message}`);
      }
    },
  };

  root.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (el && !(el as HTMLButtonElement).disabled) acts[el.dataset.act!]?.(el, e);
  });
  root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.input) inputs[el.dataset.input]?.(el);
  });
  root.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.change) changes[el.dataset.change]?.(el);
  });

  // ---------- 단축키 (명세 7절) ----------
  window.addEventListener('keydown', (e) => {
    // 키를 누르고 있으면 반복 입력이 들어온다: Space·맞힘 판정이 연타되어 문제가 여러 개 넘어가지 않도록 막는다
    if (e.repeat) return;
    const typing = (e.target as HTMLElement).matches('input, textarea, select');
    if (e.key === 'Escape') return acts.emergency(root);
    if (typing) return;
    if (e.ctrlKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      acts.undo(root);
    } else if (e.key === ' ' && (store.state.live.reveal || store.state.live.payoutPending)) {
      // 결과 발표·배 전진 대기 중 Space는 게임 단축키보다 먼저 발표를 넘긴다
      e.preventDefault();
      acts.next(root);
    } else if (!e.ctrlKey && !e.altKey && gc.key(e)) {
      e.preventDefault();
    } else if (e.key === ' ') {
      e.preventDefault();
      acts.next(root);
    } else if (e.key.toLowerCase() === 'm') {
      acts.bgm(root);
    }
  });

  // 진행자 창은 하나만: 먼저 연 창이 잠금을 쥐고 있으면 이 창에 경고를 띄운다 (두 창이 localStorage를 번갈아 덮어쓰는 것 방지)
  navigator.locks?.request('codyssey-voyage-host', { ifAvailable: true }, (lock) => {
    if (!lock) {
      ui.dupHost = true;
      render();
      return;
    }
    return new Promise<void>(() => {}); // 창이 닫힐 때까지 잠금 유지
  });

  store.subscribe(render);
  render();
  loadDefaultQuestions();
  if (hadSaved && !restored) notify('저장된 진행 상태가 깨져 처음 상태로 시작했습니다. 마지막 백업 파일이 있으면 로그 탭의 백업 불러오기로 복구하세요', true);
}
