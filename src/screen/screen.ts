// 스크린 창: 읽기 전용. 진행자 창이 보낸 상태를 그린다 (확정 전 입력값은 그리지 않음)
import { activeTeams, standings } from '../state/actions';
import { TOTAL_COINS } from '../engine/ledger';
import { createInitialState } from '../state/initial';
import { screenLabel, slotOf, voyageOf } from '../state/phases';
import { activeKey } from '../state/store';
import type { AppState, PhaseId } from '../state/types';
import { openSync } from '../sync/channel';
import { esc } from '../host/panels';
import { CUTSCENES, cutsceneHtml, typewrite } from './cutscene';
import { gameView, logbookHtml } from './gameViews';
import { commonItems, parsePrizeTable, specialItems } from '../games/prizes';
import { prizeRedrawIn, prizeView } from './prizeScene';
import { MAP_MS, mapHtml, mapLeg, playMap } from './voyageMap';
import { lobbyView, openingHtml } from './openingScene';
import { DEPART_MS, departureHtml } from './departureScene';
import { OPENING_CUTS, openingCut } from '../state/opening';
import { animLength, breakView, eventSettled, eventView, TEAM_HOLD_MS, tickEvent, type EventAnim } from './eventScene';
import { CAULDRON_MS, OTHER_GAP_MS, REVEAL_HOLD_MS, TEAM_DRAW_MS, WHEEL_MS } from '../games/draw';
import { SeaScene } from './sea';
import { centerOf, flyCoin } from './coinFlight';
import { playReveal, revealHtml } from './revealScene';
import { groupSchedule } from '../games/reveal';
import { ringHtml, tickTimers } from './timerView';
import { launchFireworks } from './fireworks';

/** 구간별 하늘 (승선 새벽 / 항해1 낮 / 항해2 노을 / 항해3 밤 / 항해4 폭풍 / 정박 아침) */
export function skyOf(p: PhaseId): string {
  if (p === 'arrival' || p === 'end') return 'morning';
  if (p === 'maintenance') return 'dusk';
  const v = voyageOf(p);
  return v ? { voyage1: 'day', voyage2: 'dusk', voyage3: 'night', voyage4: 'storm' }[v] : 'dawn';
}

/**
 * 금화를 항로 길이로 환산 (D49). 이타카까지의 길이는 팀 수에 맞춰 '평균 금화(총량÷팀 수)의 2.5배'로 잡는다
 * (10팀이면 60개). 정박 전에는 이타카 직전(90%)까지만, 정박하면 모두 이타카 항구. 마이너스 금화(D41)는 출발점
 */
export function shipProgress(coins: number, phase: PhaseId, teams: number): number {
  if (phase === 'arrival' || phase === 'end') return 1;
  const full = (2.5 * TOTAL_COINS) / Math.max(teams, 1);
  return Math.min(Math.max(coins, 0) / full, 0.9);
}


/** 입항 간격(초) */
const DOCK_STEP = 1.6;

/**
 * 입항 묶음: 1등부터, 최종 순위가 같은 배(금화·OX 생존자·몸으로 말해요가 모두 같음)는 함께 들어온다 (D28, D64)
 */
export function dockGroups(s: AppState): number[][] {
  const groups: number[][] = [];
  let lastRank = 0;
  for (const r of standings(s)) {
    if (r.rank === lastRank) groups.at(-1)!.push(r.id);
    else groups.push([r.id]);
    lastRank = r.rank;
  }
  return groups;
}

/** 입항이 시작된 뒤 시상대(신전)가 열리기까지의 초. 입항 묶음 수에 따라 길어진다 */
const podiumDelay = (groups: number) => groups * DOCK_STEP + 1.5;

/** 로마 숫자 (시상대 단) */
const ROMAN = ['', 'I', 'II', 'III'];

/** 월계관: 1등 이름 위. 가운데에서 양쪽으로 뻗은 가지에 잎이 붙는다 */
const LAUREL = `<svg class="laurel" viewBox="0 0 120 60" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
  <path d="M60 56 C34 54 16 38 12 10"/><path d="M60 56 C86 54 104 38 108 10"/></g><g fill="currentColor">${[0, 1, 2, 3, 4]
  .map((i) => {
    const x = 16 + i * 8;
    const y = 14 + i * 8;
    return `<ellipse cx="${x}" cy="${y}" rx="6" ry="2.6" transform="rotate(-50 ${x} ${y})"/><ellipse cx="${120 - x}" cy="${y}" rx="6" ry="2.6" transform="rotate(50 ${120 - x} ${y})"/>`;
  })
  .join('')}</g></svg>`;

/** 1등 뒤 왕좌 (포도주빛 높은 등받이와 팔걸이, 금 테두리) */
const THRONE = `<svg class="throne" viewBox="0 0 200 260" aria-hidden="true">
  <path d="M40 250 V40 Q40 12 70 12 H130 Q160 12 160 40 V250" fill="#5b1e2a" stroke="#e8b64c" stroke-width="5"/>
  <path d="M62 60 Q100 30 138 60" fill="none" stroke="#e8b64c" stroke-width="3"/>
  <path d="M18 150 H182 V176 H18 Z" fill="#7a2a38" stroke="#e8b64c" stroke-width="4"/>
  <circle cx="100" cy="40" r="10" fill="#e8b64c"/></svg>`;

/**
 * 이타카 입항 → 시상식 (D64): 1등부터 입항 기록이 쌓이고(공동 순위는 함께), 신전 기둥 사이로 시상대가 열린다.
 * 1등은 왕좌와 월계관, 단에는 로마 숫자, 상품은 설정 탭에서 입력한 것을 단에 새긴다.
 * delay = 입항 시작까지 남은 초 (새로고침 등으로 바로 보여줄 때는 null → 애니메이션 없이)
 */
function arrivalView(s: AppState, delay: number | null): string {
  const rows = standings(s);
  const groups = dockGroups(s);
  const teams = activeTeams(s);
  const team = (id: number) => teams.find((t) => t.id === id)!;
  const tag = (id: number) => `<span class="dock-team"><span class="swatch" style="background:${team(id).color}"></span>${esc(team(id).name)}</span>`;
  const d = (sec: number) => (delay === null ? '' : `style="animation-delay:${(delay + sec).toFixed(2)}s"`);
  const docks = groups.map((g, i) => `<li ${d(i * DOCK_STEP + 0.8)}>${g.map(tag).join('')}${g.length > 1 ? ' 함께 입항' : ' 입항'}</li>`).join('');
  // 시상대: 1~3위 안의 서로 다른 순위마다 한 단 (공동 1위면 두 팀이 1위 단에 나란히). 가운데 1위, 왼쪽 그다음, 오른쪽 그다음
  // 상품 풀 표 (D70): 단에는 그 순위만의 특별 상품, 아래에는 모든 배가 받는 공통 상품
  const table = parsePrizeTable(s.settings.prizeTable ?? '');
  const prizeOf = (rank: number) => specialItems(table, rank).join('·');
  const common = commonItems(table).join('·');
  const ranks = [...new Set(rows.map((r) => r.rank))].filter((r) => r <= 3);
  const step = (rank: number, place: number) => {
    const names = rows.filter((r) => r.rank === rank);
    const prize = prizeOf(rank);
    return `<div class="pstep place${place}">
      ${place === 1 ? THRONE + LAUREL : ''}
      <div class="pnames ${names.length > 1 ? 'tied' : ''}">${names.map((r) => `<p class="pname">${tag(r.id)}</p>`).join('')}</div>
      <p class="pcoins">${names[0].coins}</p>
      <div class="block"><span class="numeral">${ROMAN[rank]}</span>${prize ? `<span class="prize">${esc(prize)}</span>` : ''}</div></div>`;
  };
  const podium = [ranks[1], ranks[0], ranks[2]]
    .map((rank, i) => (rank === undefined ? '' : step(rank, [2, 1, 3][i])))
    .join('');
  const rest = rows
    .filter((r) => r.rank > 3)
    .map((r) => `<li><b>${r.rank}</b> ${esc(team(r.id).name)} <span>${r.coins}</span></li>`)
    .join('');
  return `<div class="arrival ${delay === null ? 'instant' : ''}">
    <ol class="docks">${docks}</ol>
    <div class="podium-wrap temple" ${d(podiumDelay(groups.length))}>
      <div class="pediment"><small aria-hidden="true">ITHACA</small><h1>최종 순위</h1></div>
      <div class="column left" aria-hidden="true"></div><div class="column right" aria-hidden="true"></div>
      <div class="podium">${podium}</div>
      <ol class="rest ${rows.filter((r) => r.rank > 3).length > 3 ? 'many' : ''}">${rest}</ol>
      ${common ? `<p class="prize-all">참가한 모든 배에게 ${esc(common)}</p>` : ''}
    </div>
  </div>`;
}

/**
 * 다음 세션 홍보 (종료 뒤 마지막 장면): 신전 박공 아래 흰 판에 QR을 크게.
 * QR은 캡처에서 잘라 4배 확대한 그림이라 image-rendering: pixelated로 모듈 경계를 또렷하게 유지한다 (멀리서 휴대폰으로 찍힘)
 */
function promoView(): string {
  // 크리스마스 연출 (모두 CSS 애니메이션, 값은 고정 수열이라 다시 그려도 같은 배치)
  // 별: 하늘 위쪽에 흩뿌리고 제각각 반짝임
  const stars = Array.from({ length: 40 }, (_, i) => `<i style="--x:${(i * 41) % 100}vw;--y:${(i * 23) % 60}vh;--d:${2 + (i % 5) * 0.6}s;--w:${-((i * 7) % 30) / 10}s"></i>`).join('');
  // 눈: 위치·크기·속도·흔들림을 다르게. 시작 지연을 음수로 줘서 장면이 뜨자마자 화면 곳곳에 눈이 있다
  const snow = Array.from(
    { length: 60 },
    (_, i) => `<i style="--x:${(i * 37) % 100}vw;--s:${0.5 + ((i * 13) % 10) / 10}vh;--d:${7 + ((i * 17) % 9)}s;--w:${-((i * 29) % 160) / 10}s;--sway:${(i % 2 ? 1 : -1) * (1 + (i % 4))}vw;--o:${0.5 + ((i * 3) % 5) / 10}"></i>`,
  ).join('');
  // 전구 줄: 박공 아래로 늘어진 줄(포물선) 위에 빨강·초록·금 전구. 이웃끼리 엇박으로 깜빡임
  const N = 25;
  const bulbs = Array.from({ length: N }, (_, i) => {
    const t = i / (N - 1);
    return `<i class="c${i % 3}" style="--x:${t * 100}%;--y:${4 * t * (1 - t) * 1.6}vh;--w:${-(i % 2) * 0.8}s"></i>`;
  }).join('');
  // 리스: 초록 고리 + 빨간 열매 + 리본 (기둥에 건다)
  const wreath = `<svg class="wreath" viewBox="0 0 40 46" aria-hidden="true"><circle cx="20" cy="20" r="13" fill="none" stroke="#1f6b3a" stroke-width="8"/><circle cx="20" cy="20" r="13" fill="none" stroke="#2f8a4c" stroke-width="3" stroke-dasharray="3 4"/><g fill="#d12f3a"><circle cx="11" cy="12" r="2"/><circle cx="29" cy="13" r="2"/><circle cx="31" cy="25" r="2"/><circle cx="9" cy="27" r="2"/></g><path d="M20 31l-6 13 6-4 6 4z" fill="#c4202e"/><circle cx="20" cy="32" r="3" fill="#e0354a"/></svg>`;
  // 호랑가시: 'WINTER POST' 양옆 장식
  const holly = `<svg class="holly" viewBox="0 0 30 16" aria-hidden="true"><path d="M2 8q5-7 12-1-5 7-12 1zM28 8q-5-7-12-1 5 7 12 1z" fill="#1f6b3a"/><g fill="#d12f3a"><circle cx="13" cy="9" r="2.4"/><circle cx="17" cy="9" r="2.4"/><circle cx="15" cy="5.6" r="2.4"/></g></svg>`;
  return `<div class="promo-stage temple xmas">
    <div class="xmas-sky" aria-hidden="true"><b class="aurora a1"></b><b class="aurora a2"></b><div class="stars">${stars}</div></div>
    <div class="snowcap" aria-hidden="true"></div>
    <div class="pediment"><small aria-hidden="true">${holly}WINTER POST${holly}</small><h1>마음을 나눌 사람에게</h1></div>
    <div class="lights" aria-hidden="true"><svg viewBox="0 0 100 10" preserveAspectRatio="none"><path d="M0 0Q50 3.2 100 0" fill="none" stroke="#2a3a2a" stroke-width=".25"/></svg>${bulbs}</div>
    <div class="column left" aria-hidden="true">${wreath}</div><div class="column right" aria-hidden="true">${wreath}</div>
    <div class="snow" aria-hidden="true">${snow}</div>
    <div class="promo-qr"><img src="assets/promo/qr.png" alt="다음 세션 겨울 우편 QR 코드"></div>
    <p class="promo-hint">카메라로 비추면 내 겨울 공간이 열려요</p>
  </div>`;
}

/** 결과 확정 연출: 금화 낙하 → 배 전진 → 순위판 재정렬까지 순위판을 이전 상태로 유지 */
const PAYOUT_HOLD_MS = 2800;
/** 이벤트 결과 두루마리를 걷을 때까지 순위판을 붙잡아 둔다 (진행자가 걷는다, D64) */
const UNTIL_CLOSED = Number.POSITIVE_INFINITY;

function boardHtml(s: AppState): string {
  const teams = activeTeams(s);
  return standings(s)
    .map((r) => {
      const t = teams.find((x) => x.id === r.id)!;
      const d = s.lastDelta[r.id] ?? 0;
      // 금화가 있는 1~3위는 금·은·동 테두리 (모두 0개인 출항 직후에는 표시하지 않음)
      const medal = r.rank <= 3 && r.coins > 0 ? ` top${r.rank}` : '';
      return `
      <li class="card${medal}" data-team="${t.id}">
        <span class="rank">${r.rank}</span>
        <svg class="pennant" viewBox="0 0 20 18" aria-hidden="true"><path d="M2 1v16" stroke="#c9b48a" stroke-width="2"/><path d="M3 2h15l-4 4.5 4 4.5H3z" fill="${t.color}"/></svg>
        <span class="name">${esc(t.name)}</span>
        <span class="coins">${r.coins}</span>
        <span class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? `+${d}` : d < 0 ? `−${-d}` : ''}</span>
      </li>`;
    })
    .join('');
}

export function startScreen(root: HTMLElement) {
  root.innerHTML = `
    <div class="screen">
      <canvas class="sea"></canvas>
      <div class="status"></div>
      <ol class="board"></ol>
      <div class="overlay-host"></div>
      <div class="logbook"></div>
      <div class="cut-host"></div>
    </div>`;
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const sea = new SeaScene($<HTMLCanvasElement>('.sea'));
  const status = $('.status');
  const board = $<HTMLOListElement>('.board');
  const overlay = $('.overlay-host');
  const logbook = $('.logbook');
  const cut = $('.cut-host');

  let last: AppState | null = null;
  /** 진행 중인 이벤트 추첨 연출 (D33) */
  let eventAnim: EventAnim | null = null;
  let frozen: AppState | null = null;
  /** 이벤트 슬롯별로 결과가 처음 보인 시각 (D45) */
  /** 순위판을 붙잡아 두는 시각. UNTIL_CLOSED면 진행자가 이벤트 두루마리를 걷을 때까지 */
  let holdUntil = 0;
  /** 결과 발표 (D55): 발표 직전 상태(배는 발표가 끝날 때 이 위치에서 출발)와 지금 움직이는 묶음 */
  let revealBase: AppState | null = null;
  let revealAnim: { index: number; until: number } | null = null;
  let stopTyping = () => {};
  /** 입항 연출 시작 시각(ms). null이면 연출 없이 결과만 */
  let arrivalAt: number | null = null;

  /** 입항 연출 시작: 컷신이 있으면 그 뒤에 */
  /** 시상대가 열리는 순간의 축하(폭죽 + 진행자 창에 환호 소리 신호) 예약 */
  let celebrateTimer = 0;
  function startArrival(s: AppState, afterMs: number) {
    arrivalAt = Date.now() + afterMs;
    const groups = dockGroups(s);
    sea.startArrival(groups, afterMs / 1000, DOCK_STEP);
    clearTimeout(celebrateTimer);
    celebrateTimer = window.setTimeout(() => {
      if (!last || (last.phase !== 'arrival' && last.phase !== 'end')) return;
      launchFireworks(root.querySelector<HTMLElement>('.screen')!);
      // 소리는 진행자 창에서 난다 (자동 재생 제한, D10): 폭죽·환호를 내라고 알린다
      sync.cue({ kind: 'podium' });
    }, afterMs + podiumDelay(groups.length) * 1000);
  }

  /** 내용이 바뀐 경우에만 교체 (CSS 애니메이션이 매번 다시 시작되지 않도록) */
  const put = (el: HTMLElement, html: string) => {
    if (el.dataset.html !== html) {
      el.innerHTML = html;
      el.dataset.html = html;
    }
  };

  /** 항해 일지: 점수가 바뀌어 순서가 바뀐 줄은 이전 자리에서 미끄러져 온다 (FLIP) */
  function renderLogbook(html: string) {
    if (logbook.dataset.html === html) return;
    const before = new Map([...logbook.querySelectorAll<HTMLElement>('li')].map((el) => [el.dataset.team, el.getBoundingClientRect().top]));
    put(logbook, html);
    logbook.classList.toggle('show', !!html);
    for (const el of logbook.querySelectorAll<HTMLElement>('li')) {
      const was = before.get(el.dataset.team);
      const dy = was === undefined ? 0 : was - el.getBoundingClientRect().top;
      if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 800, easing: 'cubic-bezier(.3,.7,.3,1)' });
    }
  }

  /** 순위판: 순서가 바뀐 카드는 이전 위치에서 미끄러져 온다 (FLIP) */
  /** 순위판에 마지막으로 보여 준 팀별 금화. 바뀐 팀을 강조하는 데 쓴다 (D45) */
  const shownCoins = new Map<string, number>();

  function renderBoard(s: AppState) {
    const html = boardHtml(s);
    if (board.dataset.html === html) return;
    const before = new Map([...board.children].map((el) => [(el as HTMLElement).dataset.team, el.getBoundingClientRect()]));
    const hadBoard = shownCoins.size > 0;
    put(board, html);
    // 11팀 이상이면 3열 (2열 6~7줄은 화면 아래로 잘린다, D67)
    const n = activeTeams(s).length;
    const cols = n > 10 ? 3 : 2;
    board.style.setProperty('--cols', String(cols));
    board.style.setProperty('--rows', String(Math.ceil(n / cols)));
    for (const el of board.children as HTMLCollectionOf<HTMLElement>) {
      const b = before.get(el.dataset.team);
      if (!b) continue;
      const a = el.getBoundingClientRect();
      const dx = b.left - a.left;
      const dy = b.top - a.top;
      // 같은 열 안에서는 미끄러지고, 다른 열로 옮기면 대각선으로 다른 카드를 가로지르지 않게 새 자리에서 떠오른다
      if (dx) el.animate([{ opacity: 0, transform: 'translateY(1.5vh)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: 150, easing: 'ease-out', fill: 'backwards' });
      else if (dy) el.animate([{ transform: `translate(0, ${dy}px)` }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.3,.7,.3,1)' });
    }
    // 금화가 바뀐 팀: 줄이 빛나고 +3 / −2 표시가 크게 떠올랐다 사라진다 (D45)
    for (const el of board.children as HTMLCollectionOf<HTMLElement>) {
      const id = el.dataset.team!;
      const coins = s.ledger.coins[Number(id)] ?? 0;
      const was = shownCoins.get(id);
      shownCoins.set(id, coins);
      if (!hadBoard || was === undefined || was === coins) continue;
      const d = coins - was;
      el.classList.add('bump', d > 0 ? 'gain' : 'loss');
      el.insertAdjacentHTML('beforeend', `<span class="pop ${d > 0 ? 'up' : 'down'}">${d > 0 ? `+${d}` : `−${-d}`}</span>`);
    }
  }

  /** 단계를 바꾸면 이전 단계의 지도·컷신 예약을 무효로 만든다 */
  let cutToken = 0;
  /** 지금 보여 주는 오프닝 컷 (OPENING_CUTS면 없음) */
  let shownCut = OPENING_CUTS;

  /**
   * 승선 명단 컷(D51)이 떠 있는 동안 진행자가 고친 팀 이름과 타이머를 제자리에서 바꾼다.
   * 컷 전체를 다시 그리면 등장 애니메이션이 처음부터 다시 돌기 때문
   */
  function patchCrew(s: AppState) {
    for (const t of activeTeams(s)) {
      const el = cut.querySelector<HTMLElement>(`.op-crew li[data-team="${t.id}"] .crew-name`);
      if (!el || el.textContent === t.name) continue;
      el.textContent = t.name;
      const li = el.parentElement!;
      li.classList.remove('renamed');
      void li.offsetWidth; // 같은 팀을 연달아 고쳐도 반짝임이 다시 돌도록
      li.classList.add('renamed');
    }
    const box = cut.querySelector<HTMLElement>('.op-crew .crew-timer');
    const html = ringHtml(s.live.eventTimer);
    if (box && box.dataset.html !== html) {
      box.dataset.html = html;
      box.innerHTML = html;
      tickTimers(cut);
    }
  }

  function showOpening(c: number, s: AppState) {
    ++cutToken;
    stopTyping();
    cut.innerHTML = openingHtml(c, s);
    if (c === 3) playMap(cut);
    stopTyping = typewrite(cut);
  }

  /** 도는 컷신·지도·오프닝을 바로 걷는다 (단계를 옮겼거나 진행자가 연출을 건너뛰었을 때) */
  function clearCut() {
    ++cutToken;
    stopTyping();
    cut.innerHTML = '';
  }

  /** 지도가 있는 단계(항해 1~4, 귀향)는 지도(MAP_MS) 뒤에 명화 컷신 (D34) */
  function playCutscene(phase: PhaseId) {
    const c = CUTSCENES[phase];
    const leg = mapLeg(phase);
    const depart = phase === 'departure';
    if (!c && !leg && !depart) return;
    const token = ++cutToken;
    stopTyping();
    // el을 cutAfter ms 동안 보여 주고 사라지게 한다
    const show = (html: string, ms: number) => {
      cut.innerHTML = html;
      const el = cut.firstElementChild as HTMLElement;
      setTimeout(() => el.classList.add('out'), ms);
      setTimeout(() => el.isConnected && el.remove(), ms + 900);
      return el;
    };
    const art = () => {
      if (token !== cutToken || !c) return;
      show(cutsceneHtml(c), c.ms);
      stopTyping = typewrite(cut);
    };
    // 출항 (D44): 소라고동 장면
    if (depart) return void show(departureHtml(), DEPART_MS);
    if (!leg) return art();
    playMap(show(`<div class="map-cut">${mapHtml(leg)}</div>`, MAP_MS));
    setTimeout(art, MAP_MS);
  }

  /** 장면 전환 (D46): 큰 파도가 화면을 덮었다가 오른쪽으로 쓸려 나가며 새 장면을 드러낸다 */
  function wipe() {
    root.querySelector('.wipe')?.remove();
    root.querySelector('.screen')!.insertAdjacentHTML(
      'beforeend',
      `<div class="wipe" aria-hidden="true"><svg viewBox="0 0 400 900" preserveAspectRatio="none"><path d="M0 0 H300 Q360 60 330 140 Q290 230 350 320 Q400 420 340 520 Q290 610 350 700 Q390 800 320 900 H0Z"/><path class="foam" d="M300 0 Q360 60 330 140 Q290 230 350 320 Q400 420 340 520 Q290 610 350 700 Q390 800 320 900"/></svg></div>`,
    );
    const el = root.querySelector('.wipe');
    setTimeout(() => el?.remove(), 1300);
  }

  function render(s: AppState) {
    const prev = last;
    last = s;
    const now = Date.now();
    // 결과를 확정한 순간부터(발표 준비·발표 중·발표 뒤 배 전진 대기) 배와 순위판을 확정 직전 자리에 붙잡아 둔다.
    // 진행자가 배 전진을 누르면(payout 신호) 새 자리로 전진 (D64)
    const holding = (x: AppState | null) => !!(x?.live.reveal || x?.live.payoutPending);
    if (!holding(s)) revealBase = null;
    else if (prev && !holding(prev)) revealBase = prev;
    const seaState = holding(s) && revealBase ? revealBase : s;
    // 스크린에 띄울 발표: 진행자가 '발표 시작'을 누른 뒤에만 (D64)
    const rv = s.live.reveal && s.live.reveal.started !== false ? s.live.reveal : null;
    // 이벤트 결과 두루마리를 진행자가 걷으면(또는 단계를 옮기면) 붙잡아 둔 순위판을 풀어 금화 변화를 보여 준다
    if (holdUntil === UNTIL_CLOSED && (s.live.eventScrollClosed === slotOf(s.phase) || (prev && prev.phase !== s.phase))) holdUntil = 0;
    sea.setState(seaState, skyOf(s.phase), (c) => shipProgress(c, s.phase, activeTeams(s).length));
    // 연출 중에는 순위판·예비금을 이전 상태로 붙잡아 결과가 먼저 드러나지 않게 한다
    // 발표 중에도 (발표 화면 뒤에 가려진) 순위판은 발표 직전 상태로 둔다. 그래야 발표가 끝난 뒤 바뀐 팀이 +로 강조된다
    const shown = now < holdUntil && frozen ? frozen : seaState;
    put(status, `<span>${screenLabel(s.phase)}</span><span>포세이돈의 보물고 <b>${shown.ledger.reserve}</b></span>`);
    renderBoard(shown);

    // 오프닝 (D35, D36): 승선 단계에서 진행자가 Space로 컷을 넘길 때마다 그리고, 다 끝나면 승선 명화 컷신으로 이어진다
    const oc = s.phase === 'boarding' ? openingCut(s.live.opening) : OPENING_CUTS;
    if (oc !== shownCut) {
      const was = shownCut;
      shownCut = oc;
      if (oc < OPENING_CUTS) {
        showOpening(oc, s);
        if (oc === 0) patchCrew(s);
      } else if (was < OPENING_CUTS && s.phase === 'boarding') playCutscene('boarding');
      // 오프닝 도중 다른 단계로 옮겼으면 오프닝을 걷어낸다
      else if (was < OPENING_CUTS) clearCut();
    }

    // 단계에 막 들어왔을 때만 컷신 (새로고침으로 다시 열었을 때는 생략). 오프닝이 도는 승선은 오프닝 뒤에
    if (s.phase === 'boarding' && shownCut === 0) patchCrew(s);
    const entered = prev && prev.phase !== s.phase;
    if (entered) wipe();
    // 이전 단계 컷신이 남아 새 장면을 덮지 않도록 먼저 걷고, 새 단계 컷신을 튼다
    if (entered && oc === OPENING_CUTS) {
      clearCut();
      playCutscene(s.phase);
    }
    if (entered && s.phase === 'arrival') startArrival(s, MAP_MS + CUTSCENES.arrival!.ms);
    if (s.phase !== 'arrival' && s.phase !== 'end') {
      arrivalAt = null;
      clearTimeout(celebrateTimer);
    }

    const game = gameView(s);
    // 항해 일지 (진행자 D 키): 결과 발표 중에는 걷는다. 금화 순위는 연출 중 붙잡아 둔 상태(shown)로
    renderLogbook(rv ? '' : logbookHtml(s, shown));
    // 노래 퀴즈: 들려준 구간이 끝나면 다시 그려 물결(재생 중 표시)을 멈춘다
    const clip = s.live.game?.clip;
    if (clip && s.live.game?.step === 'question') {
      const left = clip.at + clip.sec * 1000 + 600 - now;
      if (left > 0) setTimeout(() => last === s && render(s), left + 20);
    }
    // 몸으로 말해요 판정 표시(1초)는 시간이 지나면 다시 그려서 걷어낸다.
    // CSS 애니메이션만 믿으면 Windows "애니메이션 효과 끄기" 환경에서 판정 표시가 새 제시어를 계속 덮는다
    const fl = s.live.game?.flash;
    if (fl && now - fl.at < 1000) setTimeout(() => last && render(last), fl.at + 1000 - now + 20);
    // 몸으로 말해요 솥 추첨(D69): 연출 시간이 지나면 다시 그려 당첨 팀 이름판으로 바꾼다
    const dr = s.live.game?.step === 'draw' ? s.live.game.draw : null;
    if (dr && now - dr.at < CAULDRON_MS) setTimeout(() => last === s && render(s), dr.at + CAULDRON_MS - now + 20);
    let ev = game ? null : s.phase === 'maintenance' ? { html: breakView(s), full: false } : eventView(s, eventAnim, now);
    // 이벤트 결과 두루마리는 진행자가 Space로 걷을 때까지 둔다 (D64). 걷으면 메인 화면(바다·순위판)
    const slot = slotOf(s.phase);
    if (slot && eventSettled(s, eventAnim, now) && s.live.eventScrollClosed === slot) ev = null;
    const port = s.phase === 'arrival' || s.phase === 'end' ? arrivalView(s, arrivalAt === null ? null : (arrivalAt - now) / 1000) : null;
    // 결과 발표: 진행자가 Space로 한 묶음 넘길 때마다(shown + 1) 그 묶음을 움직인다. 새로고침이면 움직임 없이
    let playIndex: number | null = null;
    if (rv) {
      const before = prev?.live.reveal;
      if (before && before.voyage === rv.voyage && rv.shown === before.shown + 1 && rv.shown <= rv.groups.length) {
        const index = rv.shown - 1;
        const ms = groupSchedule(rv.groups[index], index === rv.groups.length - 1).endAt;
        revealAnim = { index, until: now + ms };
        playIndex = index;
        // 움직임이 끝나면 정적인 화면으로 다시 그린다
        setTimeout(() => last && render(last), ms + 20);
      }
    }
    const animIndex = revealAnim && now < revealAnim.until ? revealAnim.index : null;
    if (rv) {
      sea.paused = true;
      put(overlay, `<div class="overlay full">${revealHtml(s, animIndex)}</div>`);
      if (playIndex !== null) playReveal(overlay, s, playIndex);
      tickTimers(root);
      return;
    }
    revealAnim = null;
    // 다음 세션 홍보: 바다를 덮는 전체 화면. 퇴장하는 동안 그대로 둔다
    if (s.phase === 'promo') {
      sea.paused = true;
      put(overlay, `<div class="overlay full">${promoView()}</div>`);
      tickTimers(root);
      return;
    }
    // 상품 공개 (D70): 시상대 뒤 진행자가 시작하면 신전 카드판이 화면을 덮는다. 두구두구가 끝나는 순간 다시 그려 카드를 뒤집는다
    if (s.phase === 'arrival' && s.live.prizeReveal) {
      sea.paused = true;
      put(overlay, `<div class="overlay full">${prizeView(s, now)}</div>`);
      const wait = prizeRedrawIn(s, now);
      if (wait !== null) setTimeout(() => last === s && render(s), wait + 20);
      tickTimers(root);
      return;
    }
    // 전체 화면 장면이 바다를 덮으면 바다 그리기를 멈춘다 (입항 화면 .clear는 바다가 비쳐 보이므로 계속 그림)
    sea.paused = s.phase === 'setup' || !!game || !!ev?.full;
    put(overlay, s.phase === 'setup' ? `<div class="overlay full lobby-wrap">${lobbyView()}</div>` : game ? `<div class="overlay full">${game}</div>` : ev ? `<div class="overlay ${ev.full ? 'full wall' : ''}">${ev.html}</div>` : port ? `<div class="overlay full clear">${port}</div>` : '');
    // 순풍·장기자랑 두루마리: 받은 금화 수만큼 보물고(상단 숫자)에서 팀 이름으로 날아간다. 두루마리가 펼쳐진 뒤(0.6초)부터
    const gainScroll = overlay.querySelector<HTMLElement>('.scroll[data-gain]:not([data-flown])');
    const target = gainScroll?.querySelector('.target');
    if (gainScroll && target) {
      gainScroll.dataset.flown = '1';
      const from = centerOf(status.querySelector('b') ?? status);
      for (let k = 0; k < Number(gainScroll.dataset.gain); k++) flyCoin(root.querySelector<HTMLElement>('.screen')!, from, centerOf(target), 600 + k * 160);
    }
    tickTimers(root);
  }

  // 진행자 창이 아직 없어도 마지막 저장 상태(없으면 기본 상태)를 먼저 보여준다
  // 저장본이 깨졌어도 빈 화면이 되지 않게 기본 상태로 시작한다 (진행자 창이 열리면 곧 최신 상태를 보내 준다)
  let saved: AppState | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(activeKey(localStorage)) ?? 'null')?.state ?? null;
  } catch {
    saved = null;
  }
  render(saved ?? createInitialState());

  const sync = openSync();
  sync.onState(render);
  sync.onCue((cue) => {
    if (!last) return;
    if (cue.kind === 'teamDraw' || cue.kind === 'roulette') {
      const start = Date.now();
      eventAnim =
        cue.kind === 'teamDraw'
          ? { ...(cue as unknown as Omit<Extract<EventAnim, { kind: 'team' }>, 'kind' | 'start'>), kind: 'team', start }
          : { ...(cue as unknown as Omit<Extract<EventAnim, { kind: 'wheel' }>, 'kind' | 'start'>), kind: 'wheel', start };
      const len = animLength(eventAnim);
      if (cue.kind === 'roulette') {
        // 결과 두루마리가 펼쳐지기 전에 순위판이 금화 변동을 먼저 보여주지 않도록 붙잡는다
        // 두루마리를 보여 주는 동안에도 붙잡아 두었다가, 메인 화면으로 돌아올 때 순위판이 바뀌며 강조된다 (D45)
        frozen = last;
        holdUntil = UNTIL_CLOSED;
      }
      render(last);
      // 장면이 바뀌는 시각마다 다시 그린다 (포스터 → 조타륜, 조타륜 → 상대 팀 포스터 → 두루마리)
      for (const at of [TEAM_DRAW_MS + TEAM_HOLD_MS, WHEEL_MS + OTHER_GAP_MS, WHEEL_MS + REVEAL_HOLD_MS, len + 50]) setTimeout(() => last && render(last), at);
      animate();
    } else if (cue.kind === 'ping') {
      // 진행자 창의 행사 전 점검: 상태를 다시 요청해 연결됐음을 알린다
      sync.request();
    } else if (cue.kind === 'skip') {
      // 진행자가 연출을 건너뜀: 컷신을 걷고, 추첨 연출은 끝난 상태(대기 화면·결과 두루마리)로 바로 넘긴다
      clearCut();
      if (eventAnim) {
        const wasWheel = eventAnim.kind === 'wheel';
        eventAnim = null;
        if (wasWheel) holdUntil = UNTIL_CLOSED;
      }
      if (last.phase === 'arrival' && arrivalAt !== null && arrivalAt > Date.now()) startArrival(last, 0);
      overlay.dataset.html = '';
      render(last);
    } else if (cue.kind === 'arrival') {
      startArrival(last, 0);
      overlay.dataset.html = '';
      render(last);
    } else if (cue.kind === 'payout') {
      // 발표를 거쳤으면 발표 직전 순위판을 붙잡고, 배가 전진한 뒤 새 순위로 다시 정렬된다
      frozen = revealBase ?? last;
      revealBase = null;
      holdUntil = Date.now() + PAYOUT_HOLD_MS;
      sea.beginPayout();
      setTimeout(() => last && render(last), PAYOUT_HOLD_MS);
    }
  });
  /** 추첨 연출 중에는 매 프레임 불빛·조타륜을 칠한다 */
  function animate() {
    const a = eventAnim;
    if (!a || Date.now() - a.start > animLength(a) + 100) return;
    tickEvent(root, a, Date.now());
    requestAnimationFrame(animate);
  }

  sync.request();
  setInterval(() => tickTimers(root), 200);
}
