// 스크린 이벤트 장면 (D33): 현상수배 포스터 팀 추첨 → 조타륜 → (상대 팀 추첨) → 양피지 두루마리 결과.
// HTML은 장면이 바뀔 때만 다시 그리고, 불빛 이동·조타륜 회전은 tickEvent()가 매 프레임 같은 시간표(games/draw.ts)로 칠한다
import { fmtSec } from '../games/logic';
import { EVENT_IDS, EVENT_NAMES, type EventId } from '../engine/events';
import type { TeamId } from '../engine/payout';
import {
  drawPlan,
  EVENT_MOOD,
  HIT_PAUSE_MS,
  OTHER_DRAW_MS,
  OTHER_GAP_MS,
  REVEAL_HOLD_MS,
  revealDelay,
  TEAM_DRAW_MS,
  TEAM_TAIL_MS,
  WHEEL_CRAWL_AT,
  WHEEL_MS,
  wheelAngle,
  wheelEnd,
} from '../games/draw';
import { activeTeams, drawCandidates, slotResult, teamName, usedEvents } from '../state/actions';
import { slotOf } from '../state/phases';
import type { AppState } from '../state/types';
import { esc } from '../host/panels';
import { ringHtml } from './timerView';

/** 진행자 창의 추첨 신호로 시작하는 연출. start = 신호를 받은 시각(Date.now) */
export type EventAnim =
  | { kind: 'team'; slot: number; teamId: TeamId; candidates: TeamId[]; start: number }
  | { kind: 'wheel'; slot: number; eventId: EventId | null; teamId: TeamId | null; otherId: TeamId | null; others: TeamId[]; start: number };

/** 팀 추첨이 멈춘 뒤 정적(HIT_PAUSE_MS) → 단검 → 꽂힌 포스터를 보여 주는 시간. 그다음 조타륜 대기 화면 */
export const TEAM_HOLD_MS = 2300;

/** 연출이 끝나는 시각(신호 기준 ms). 이때까지 스크린이 장면을 다시 그리고 순위판을 붙잡는다 */
export const animLength = (a: EventAnim) => (a.kind === 'team' ? TEAM_DRAW_MS + TEAM_HOLD_MS : a.eventId ? revealDelay(!!a.otherId) : 0);

const EVENT_TEXT: Record<EventId, string> = {
  fairWind: '바람의 신 아이올로스가 순풍을 담은 자루를 건넸습니다. {gain}',
  poseidon: '포세이돈이 분노했습니다. 드라크마 −2',
  pirates: '키코네스족의 도시를 약탈합니다. 드라크마 2개를 빼앗을 배: {other}',
  treasure: '파이아케스의 연회에 초대받았습니다! 팀 대표 한 명이 {treasure} 장기자랑에 성공하면 드라크마 +4',
  crewSwap: '헤르메스의 장난! 선원 한 명을 맞바꿀 배: {other}',
  calypso: '칼립소가 거래를 걸어 왔습니다. 드라크마를 통째로 맞바꿀 배: {other}',
  athena: '아테나가 이 배를 지켜 줍니다. {gain}',
  fog: '로토스 열매를 먹고 모든 것을 잊었습니다. 아무 일도 없었습니다',
};

/** 상대 팀 추첨 화면 제목 */
const OTHER_TITLE: Partial<Record<EventId, string>> = {
  pirates: '약탈당할 배는?',
  crewSwap: '선원을 맞바꿀 배는?',
  calypso: '드라크마를 맞바꿀 배는?',
};

/** 이벤트별 밀랍 도장 색(양피지 위에서 읽히는 짙은 색)과 24×24 선 아이콘 */
const EVENT_ART: Record<EventId, { color: string; icon: string }> = {
  fairWind: { color: '#2f7d52', icon: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"/>' },
  poseidon: { color: '#285595', icon: '<path d="M12 22V7M6 4v4a6 6 0 0 0 12 0V4M12 3v4M4 6l2-3 2 3M16 6l2-3 2 3M10 5l2-3 2 3"/>' },
  pirates: { color: '#8e2b23', icon: '<path d="M6 11a6 6 0 1 1 12 0v3l-2 2v3H8v-3l-2-2z"/><circle cx="9.5" cy="11" r="1.5"/><circle cx="14.5" cy="11" r="1.5"/><path d="M11 19v-2M13 19v-2"/>' },
  treasure: { color: '#a8770e', icon: '<path d="M3 11h18v9H3zM3 11a9 5 0 0 1 18 0M10 13h4v3h-4z"/>' },
  crewSwap: { color: '#5b4a8a', icon: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>' },
  calypso: { color: '#9a3f73', icon: '<circle cx="8" cy="8" r="4"/><circle cx="16" cy="16" r="4"/><path d="M15 3h5v5M9 21H4v-5"/>' },
  athena: { color: '#566579', icon: '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>' },
  fog: { color: '#5f5a52', icon: '<path d="M4 8h12M7 12h14M3 16h12M9 20h8"/>' },
};

const icon = (e: EventId) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EVENT_ART[e].icon}</svg>`;

/** 내려 꽂히는 단검 (칼끝이 아래) */
const DAGGER = `<svg class="dagger" viewBox="0 0 20 60" aria-hidden="true">
  <circle cx="10" cy="4" r="3.2" fill="#c99a3a"/><rect x="8" y="6" width="4" height="15" rx="1" fill="#5a3a22"/>
  <rect x="2" y="21" width="16" height="3.4" rx="1.7" fill="#c99a3a"/><path d="M7 24.4h6L10 60z" fill="#dfe3e8" stroke="#6b7480" stroke-width="0.8"/></svg>`;

// ---------- 장면 고르기 ----------

type Mode = 'board' | 'helm' | 'other' | 'result' | 'skip';

function modeOf(s: AppState, slot: number, anim: EventAnim | null, now: number): Mode {
  if (anim?.slot === slot) {
    const t = now - anim.start;
    if (anim.kind === 'team' && t < animLength(anim)) return 'board';
    if (anim.kind === 'wheel' && anim.eventId) {
      if (t < WHEEL_MS + (anim.otherId ? OTHER_GAP_MS : REVEAL_HOLD_MS)) return 'helm';
      if (anim.otherId && t < animLength(anim)) return 'other';
    }
  }
  const r = slotResult(s, slot);
  if (r) return r.eventId ? 'result' : 'skip';
  return s.events.pending?.slot === slot ? 'helm' : 'board';
}


/**
 * 이 이벤트 단계가 결과까지 끝났는지 (결과 두루마리 또는 건너뜀이 보이는 상태).
 * 보물섬은 진행자가 성공·실패를 판정해야 끝난 것으로 본다
 */
export function eventSettled(s: AppState, anim: EventAnim | null, now: number): boolean {
  const slot = slotOf(s.phase);
  if (!slot) return false;
  const m = modeOf(s, slot, anim?.slot === slot ? anim : null, now);
  const r = slotResult(s, slot);
  return m === 'skip' || (m === 'result' && !(r?.eventId === 'treasure' && r.success === null));
}

/** 이벤트 단계 화면. full이면 화면 전체를 덮는다(포스터 벽·조타륜), 아니면 바다 위 두루마리 */
export function eventView(s: AppState, anim: EventAnim | null, now: number): { html: string; full: boolean } | null {
  const slot = slotOf(s.phase);
  if (!slot) return null;
  const mine = anim?.slot === slot ? anim : null;
  switch (modeOf(s, slot, mine, now)) {
    case 'board': {
      const drawing = mine?.kind === 'team';
      const candidates = drawing ? mine.candidates : drawCandidates(s);
      return { full: true, html: posterWall(s, slot, '이번 신탁의 주인공은?', candidates, null, drawing ? 'team' : '') };
    }
    case 'helm': {
      const teamId = mine?.kind === 'wheel' ? mine.teamId : s.events.pending!.teamId;
      return { full: true, html: helmScene(s, slot, teamId!, mine?.kind === 'wheel' ? mine : null) };
    }
    case 'other': {
      const a = mine as Extract<EventAnim, { kind: 'wheel' }>;
      return { full: true, html: posterWall(s, slot, OTHER_TITLE[a.eventId!]!, a.others, a.teamId, 'other') };
    }
    case 'skip':
      return { full: false, html: scroll(`<p class="slot">운명의 신탁 ${slot}</p><h2>잔잔한 바다</h2><p>이번 신탁은 건너뜁니다</p>`, '#5f5a52', 'neutral') };
    case 'result':
      return { full: false, html: resultScroll(s, slot) };
  }
}

// ---------- 현상수배 포스터 벽 ----------

/**
 * 활성 팀 포스터를 모두 붙이고, 후보가 아닌 팀은 흐리게(target은 '대상' 표시).
 * draw: 'team'·'other'면 tickEvent가 불빛을 옮긴다(금색·붉은색). 빈 문자열이면 대기 중이라 포스터가 통통 튄다
 */
function posterWall(s: AppState, slot: number, title: string, candidates: TeamId[], target: TeamId | null, draw: '' | 'team' | 'other'): string {
  const teams = activeTeams(s);
  const posters = teams
    .map((t, i) => {
      const cls = t.id === target ? 'target' : candidates.includes(t.id) ? '' : 'out';
      const tilt = ((i * 53) % 7) - 3;
      // 바깥 .poster는 기울기·불빛, 안쪽 .paper는 찢긴 종이 모양(clip-path가 불빛과 단검을 자르지 않도록 분리)
      return `<div class="poster ${cls}" data-team="${t.id}" style="--tilt:${tilt}deg;--i:${i}">
        <div class="paper">
          <span class="nail"></span>
          <p class="wanted">현상수배</p>
          <p class="pname">${esc(t.name)}</p>
          <p class="bounty">현상금 <b>${s.ledger.coins[t.id] ?? 0}</b> 드라크마</p>
          <span class="seal" style="background:${t.color}"></span>
          ${cls === 'target' ? '<span class="tag">대상</span>' : ''}
        </div>
        ${DAGGER}
      </div>`;
    })
    .join('');
  return `<div class="wood-wall">
    <p class="draw-slot">운명의 신탁 ${slot}</p>
    <h1 class="draw-title">${title}</h1>
    <div class="posters ${draw ? `drawing ${draw}` : ''} ${teams.length > 12 ? 'dense' : ''}" data-draw="${draw}" style="--cols:${teams.length <= 6 ? teams.length : Math.ceil(teams.length / 2)}">${posters}</div>
    ${draw ? '<div class="vignette"></div>' : ''}
  </div>`;
}

// ---------- 조타륜 ----------

const SEG = 360 / EVENT_IDS.length;
/** 각도 a(시계 방향, 위 = 0°), 반지름 r인 점 [x, y] */
const xy = (r: number, a: number) => {
  const rad = (a * Math.PI) / 180;
  return [(r * Math.sin(rad)).toFixed(2), (-r * Math.cos(rad)).toFixed(2)];
};
const pt = (r: number, a: number) => xy(r, a).join(' ');

/** 나무 조타륜 SVG. 손잡이 사이 8칸에 이벤트 그림·이름, 이미 나온 이벤트 칸은 어둡게 */
/**
 * 칸 글자를 관람차처럼 항상 위를 향하게: 칸 각도 a + 조타륜 회전 θ만큼 글자 묶음 가운데(0, -56)를 기준으로 거꾸로 돌린다.
 * 그래야 아래쪽 칸(아테나, 칼립소 등)도 뒤집히지 않는다
 */
const uprightAt = (a: number, wheel: number) => `rotate(${-(a + wheel)} 0 -56)`;

function helmSvg(used: EventId[]): string {
  const wedges = EVENT_IDS.map((e, i) => {
    const a0 = i * SEG;
    const a1 = a0 + SEG;
    const done = used.includes(e);
    // 이름은 '의' 뒤에서 두 줄로 나눈다 (예: 아이올로스의 / 바람 자루). 바깥쪽 줄이 칸이 넓어 긴 쪽을 위에 둔다
    const name = EVENT_NAMES[e];
    const cut = name.indexOf('의 ');
    const lines = cut < 0 ? [name] : [name.slice(0, cut + 1), name.slice(cut + 2)];
    const text = lines.map((l, k) => `<text y="${lines.length === 1 ? -44 : -48 + k * 7.5}">${l}</text>`).join('');
    return `<path class="wedge ${done ? 'done' : ''}" d="M${pt(24, a0)} L${pt(73, a0)} A73 73 0 0 1 ${pt(73, a1)} L${pt(24, a1)} A24 24 0 0 0 ${pt(24, a0)}Z" fill="${i % 2 ? '#e6d2a0' : '#efdfb4'}"/>
      <g class="wlabel ${done ? 'done' : ''}" transform="rotate(${a0 + SEG / 2})">
        <g class="wl-in" data-a="${a0 + SEG / 2}" transform="${uprightAt(a0 + SEG / 2, 0)}">
          <g transform="translate(-7.5 -69) scale(0.62)" stroke="${EVENT_ART[e].color}" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${EVENT_ART[e].icon}</g>
          ${text}
        </g>
      </g>`;
  }).join('');
  // 손잡이: 칸 경계마다 바퀴살이 테 밖으로 뻗어 나온 나무 손잡이
  const spokes = EVENT_IDS.map((_, i) => {
    const [x1, y1] = xy(22, i * SEG);
    const [x2, y2] = xy(96, i * SEG);
    const [kx, ky] = xy(101, i * SEG);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="spoke"/><circle cx="${kx}" cy="${ky}" r="7.5" class="knob"/>`;
  }).join('');
  return `<svg viewBox="-112 -112 224 224" aria-hidden="true">
    <defs>
      <radialGradient id="brass" cx="35%" cy="35%"><stop offset="0" stop-color="#fff1b8"/><stop offset=".5" stop-color="#d9a441"/><stop offset="1" stop-color="#7a5418"/></radialGradient>
      <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a5a32"/><stop offset=".5" stop-color="#6b4224"/><stop offset="1" stop-color="#4a2d17"/></linearGradient>
    </defs>
    ${spokes}
    ${wedges}
    <circle r="78" fill="none" stroke="url(#wood)" stroke-width="11"/>
    <circle r="78" fill="none" stroke="#2b1a0c" stroke-width="0.8" stroke-dasharray="2 5"/>
    <circle r="73.5" fill="none" stroke="#2b1a0c" stroke-width="1.2"/>
    <circle r="22" fill="url(#brass)" stroke="#5a3d12" stroke-width="1.5"/>
    <path d="M0 -14 L3.5 -4 L14 -4 L5.5 2.5 L8.5 13 L0 6.5 L-8.5 13 L-5.5 2.5 L-14 -4 L-3.5 -4Z" fill="#7a5418" opacity=".55"/>
  </svg>`;
}

function helmScene(s: AppState, slot: number, teamId: TeamId, anim: Extract<EventAnim, { kind: 'wheel' }> | null): string {
  const team = s.teams.find((t) => t.id === teamId)!;
  // 도는 중에는 이번에 뽑힌 이벤트를 흐리게 하지 않는다
  const used = usedEvents(s).filter((e) => e !== anim?.eventId);
  const end = anim?.eventId ? wheelEnd(anim.eventId, slot) : 0;
  return `<div class="helm-scene">
    <p class="draw-slot">운명의 신탁 ${slot}</p>
    <p class="helm-banner"><span class="swatch" style="background:${team.color}"></span>${esc(team.name)}의 운명을 정할 조타륜</p>
    <div class="helm">
      <div class="helm-rot" data-end="${end}">${helmSvg(used)}</div>
      <svg class="helm-pin" viewBox="0 0 30 40" aria-hidden="true"><path d="M2 2h26L15 38z" fill="url(#pinb)" stroke="#5a3d12" stroke-width="2"/>
        <defs><linearGradient id="pinb"><stop offset="0" stop-color="#fff1b8"/><stop offset="1" stop-color="#b8862f"/></linearGradient></defs></svg>
    </div>
    ${anim ? '<div class="helm-now"><small>바늘이 가리키는 운명</small><b></b></div><div class="vignette"></div>' : '<p class="helm-hint">진행자가 조타륜을 돌립니다</p>'}
  </div>`;
}

// ---------- 결과 두루마리 + 금화 비·번개 ----------

function scroll(body: string, color: string, mood: 'good' | 'bad' | 'neutral', gain: number | null = null): string {
  const coins =
    mood === 'good' && gain === null
      ? `<div class="fx fx-coins">${Array.from(
          { length: 36 },
          (_, i) => `<i style="--x:${(i * 37) % 100}vw;--d:${1.5 + ((i * 13) % 10) / 10}s;--w:${((i * 7) % 12) / 10}s;--r:${360 * (2 + (i % 3))}deg"></i>`,
        ).join('')}</div>`
      : '';
  const storm =
    mood === 'bad'
      ? `<div class="fx fx-storm"><svg class="bolt" viewBox="0 0 40 100" aria-hidden="true"><path d="M24 0 L8 52 H20 L12 100 L34 38 H22 L30 0Z"/></svg></div>`
      : '';
  return `<div class="fx fx-flash"></div>${storm}${coins}<div class="scroll mood-${mood}" style="--ev:${color}"${gain !== null ? ` data-gain="${gain}"` : ''}>${body}</div>`;
}

/** 실제로 받은 금화 문구. 예비금(보물고)이 모자라 덜 받았으면 그렇게 알린다. 옛 저장본(amount 없음)은 정해진 수치 */
function gainText(amount: number | undefined, full: number): string {
  if (amount === undefined || amount >= full) return `드라크마 +${full}`;
  return amount > 0 ? `보물고가 바닥나 드라크마 +${amount}만 받았습니다` : '보물고가 바닥나 드라크마를 받지 못했습니다';
}

function resultScroll(s: AppState, slot: number): string {
  const r = slotResult(s, slot)!;
  const e = r.eventId!;
  const team = s.teams.find((t) => t.id === r.teamId)!;
  const text = EVENT_TEXT[e].replace('{other}', r.otherId ? esc(teamName(s, r.otherId)) : '').replace('{treasure}', fmtSec(s.settings.times.treasure)).replace('{gain}', gainText(r.amount, e === 'athena' ? 2 : 3));
  const treasure =
    e === 'treasure'
      ? r.success === null
        ? `<div class="event-timer">${ringHtml(s.live.eventTimer)}</div>`
        : `<p class="outcome">${r.success ? `장기자랑 성공! ${gainText(r.amount, 4)}` : '미션 실패'}</p>`
      : '';
  // 보물섬은 판정이 나야 좋고 나쁨이 갈린다: 성공하면 그때 금화 비
  // 보물고가 바닥나 한 개도 못 받았으면 금화 비를 내리지 않는다
  const mood = r.amount === 0 && (e === 'fairWind' || e === 'athena' || e === 'treasure') ? 'neutral' : e === 'treasure' ? (r.success ? 'good' : 'neutral') : EVENT_MOOD[e];
  return scroll(
    // 이벤트 명화 (D70, public/assets/art/events, 출처는 art/SOURCES.md). 인장이 그림 아래쪽에 걸친다
    `<img class="ev-art" src="assets/art/events/${e}.jpg" alt="">
    <div class="seal">${icon(e)}</div>
    <p class="slot">운명의 신탁 ${slot}</p>
    <h2>${EVENT_NAMES[e]}</h2>
    <p class="target"><span class="swatch" style="background:${team.color}"></span>${esc(team.name)}</p>
    <p>${text}</p>${treasure}`,
    EVENT_ART[e].color,
    mood,
    // 순풍·아테나(D69)·장기자랑 성공은 실제 받은 금화 수만큼 날린다 (옛 저장본은 정해진 수치)
    e === 'fairWind' || (e === 'treasure' && r.success) ? (r.amount ?? (e === 'fairWind' ? 3 : 4)) : e === 'athena' && r.amount !== undefined ? r.amount : null,
  );
}

/** 정비 구간: 5분 쉬는 시간 안내와 남은 시간 (두루마리) */
export function breakView(s: AppState): string {
  const m = s.live.mission;
  // 쉬는 시간 뒤 선원 교류 미션 (D66): 미션 문구, 타이머, 성공한 팀(+금화)
  if (m) {
    const done = m.teams
      .map((t) => {
        const team = s.teams.find((x) => x.id === t.id);
        return team ? `<li><span class="swatch" style="background:${team.color}"></span>${esc(team.name)} <b>+${t.amount}</b></li>` : '';
      })
      .join('');
    return `<div class="scroll mood-good mission" style="--ev:#2f7d52">
    <p class="slot">선원 교류 미션 · 성공한 배마다 드라크마 +${s.settings.mission.reward}</p>
    <h2>${esc(s.settings.mission.text)}</h2>
    ${s.live.eventTimer ? `<div class="event-timer">${ringHtml(s.live.eventTimer, 'big')}</div>` : ''}
    <ol class="mission-teams">${done || '<li class="empty">먼저 나오는 선원의 배가 드라크마를 받습니다</li>'}</ol>
  </div>`;
  }
  return `<div class="scroll mood-neutral" style="--ev:#6b4224">
    <p class="slot">아이올리아 섬 정박</p>
    <h2>쉬는 시간</h2>
    <p>${fmtSec(s.settings.times.break)} 동안 자리에서 일어나<br>다른 팀 선원들과 이야기를 나눠 보세요</p>
    ${s.live.eventTimer ? `<div class="event-timer">${ringHtml(s.live.eventTimer, 'big')}</div>` : ''}
  </div>`;
}

// ---------- 매 프레임: 불빛·조타륜 ----------

/**
 * 탈락식 추첨 (D68): 탈락한 포스터를 어둡게, 남은 팀 사이로 불빛을 옮기고,
 * 멈춘 뒤 정적(HIT_PAUSE_MS)이 지나면 target 포스터에 단검을 꽂는다. 화면 가장자리는 갈수록 어두워진다
 */
function paintPosters(wall: HTMLElement, ids: TeamId[], target: TeamId, t: number, ms: number, tail = 0) {
  const plan = drawPlan(ids, target, ms, undefined, tail);
  let lit: TeamId | null = null;
  for (const h of plan.hops) if (h.at <= t) lit = h.id;
  wall.querySelectorAll<HTMLElement>('.poster').forEach((p) => {
    const id = Number(p.dataset.team);
    p.classList.toggle('gone', plan.out.some((o) => o.id === id && o.at <= t));
    p.classList.toggle('lit', t >= 0 && id === lit);
    p.classList.toggle('hit', t >= ms + HIT_PAUSE_MS && id === target);
  });
  if (!tail) return vignette(wall.parentElement, t / ms);
  // 슬로우모션 (팀 추첨 마지막 불빛 3번): 가장자리만 짙어진다. 포스터 벽 확대는 이름이 잘려 읽기 어려워 넣지 않는다
  const k = slow(t - (ms - tail), tail);
  vignette(wall.parentElement, 0.55 * (t / ms) + 0.45 * k);
}

/** 슬로우모션 진행 정도 0~1 (부드럽게 시작·끝). t = 슬로우모션 시작부터 ms, len = 슬로우모션 길이 */
function slow(t: number, len: number): number {
  const k = Math.min(1, Math.max(0, t / len));
  return k * k * (3 - 2 * k);
}

/** 가장자리 어둠: 진행 비율 k(0~1)만큼 진하게 */
function vignette(scene: Element | null, k: number) {
  const v = scene?.querySelector<HTMLElement>('.vignette');
  if (v) v.style.opacity = String(Math.min(1, Math.max(0, k)) * 0.9);
}

export function tickEvent(root: ParentNode, anim: EventAnim | null, now: number): void {
  if (!anim) return;
  const t = now - anim.start;
  const wall = root.querySelector<HTMLElement>('.posters[data-draw]');
  if (anim.kind === 'team' && wall?.dataset.draw === 'team') paintPosters(wall, anim.candidates, anim.teamId, t, TEAM_DRAW_MS, TEAM_TAIL_MS);
  if (anim.kind === 'wheel') {
    const rot = root.querySelector<HTMLElement>('.helm-rot');
    if (rot && anim.eventId) {
      const angle = wheelAngle(t, Number(rot.dataset.end), WHEEL_MS);
      rot.style.transform = `rotate(${angle}deg)`;
      rot.querySelectorAll<SVGGElement>('.wl-in').forEach((g) => g.setAttribute('transform', uprightAt(Number(g.dataset.a), angle)));
      // 바늘 아래 칸 이름 (D68): 도는 동안 계속 바뀌고, 멈추면 굳는다
      const now = root.querySelector<HTMLElement>('.helm-now');
      if (now) {
        const top = (((-angle % 360) + 360) % 360);
        const name = EVENT_NAMES[EVENT_IDS[Math.floor(top / SEG) % EVENT_IDS.length]];
        const b = now.querySelector('b')!;
        if (b.textContent !== name) b.textContent = name;
        now.classList.toggle('settled', t >= WHEEL_MS);
      }
      // 슬로우모션 (기어가기 3초): 조타륜이 서서히 다가오고 가장자리가 짙어진다
      const k = slow(t - WHEEL_CRAWL_AT, WHEEL_MS - WHEEL_CRAWL_AT);
      const helm = rot.closest<HTMLElement>('.helm');
      if (helm) helm.style.transform = `scale(${1 + 0.15 * k})`;
      vignette(rot.closest('.helm-scene'), 0.55 * (t / WHEEL_MS) + 0.45 * k);
    }
    if (wall?.dataset.draw === 'other' && anim.otherId) paintPosters(wall, anim.others, anim.otherId, t - WHEEL_MS - OTHER_GAP_MS, OTHER_DRAW_MS);
  }
}
