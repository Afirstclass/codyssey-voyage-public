// 스크린 결과 발표 (D55): 금화 탑. 왼쪽 꼴찌 → 오른쪽 1위, 공개 전 탑은 천으로 덮어 둔다.
// HTML은 공개한 묶음 수가 바뀔 때만 다시 그리고, 방금 공개한 묶음의 움직임은 playReveal()이 Web Animations로 붙인다.
// 박자는 games/reveal.ts의 시간표를 진행자 창 효과음과 같이 쓴다
import { GAME_POOLS } from '../engine/ledger';
import { groupSchedule, revealMode, UNVEIL_MS, FLIGHT_MS, RISE_MS, DRUMROLL_MS, type Reveal, type RevealTeam } from '../games/reveal';
import { VOYAGE_INFO } from '../state/phases';
import type { AppState } from '../state/types';
import { esc } from '../host/panels';
import { centerOf, flyCoin } from './coinFlight';

/** 스프링처럼 살짝 넘쳤다 돌아오는 이징 (탑 솟기), 튕기며 내려앉는 이징 (금화 조각) */
const SPRING = 'linear(0, 0.25 8%, 0.72 20%, 1.08 34%, 1.12 42%, 1.02 58%, 0.98 70%, 1)';
const BOUNCE = 'linear(0, 0.3 25%, 1 50%, 0.88 62%, 1 75%, 0.97 86%, 1)';

/** 공개 순서대로 늘어선 팀 (왼쪽 꼴찌 → 오른쪽 1위)과 각 팀이 속한 묶음 번호 */
function columns(rv: Reveal): { team: RevealTeam; group: number; rank: number }[] {
  return rv.groups.flatMap((g, i) => g.teams.map((team) => ({ team, group: i, rank: g.rank })));
}

/** 동점이면 "공동 N위" */
function rankLabel(rv: Reveal, group: number): string {
  const g = rv.groups[group];
  return `${g.teams.length > 1 ? '공동 ' : ''}${g.rank}위`;
}

/** 금화 한 조각 높이(vh). 가장 높은 탑이 화면 탑 영역(약 52vh)을 넘지 않게 줄인다 (2팀이면 1위가 46개) */
function sliceVh(rv: Reveal): number {
  const max = Math.max(1, ...rv.groups.flatMap((g) => g.teams.map((t) => t.award + t.athena)));
  return Math.min(4.4, 52 / max);
}

const slices = (n: number) => '<i class="slice"></i>'.repeat(n);

/**
 * 발표 화면 HTML. anim = 지금 움직이는 묶음 번호: 그 묶음은 아직 덮인 채로 그리고 playReveal()이 걷어 낸다.
 * 새로고침으로 다시 열면 anim 없이 공개한 데까지 바로 보여 준다
 */
export function revealHtml(s: AppState, anim: number | null): string {
  const rv = s.live.reveal!;
  const cols = columns(rv);
  const open = (group: number) => group < rv.shown && group !== anim;
  const paid = cols.filter((c) => open(c.group)).reduce((a, c) => a + c.team.award, 0);
  const info = VOYAGE_INFO[rv.voyage];
  const team = (id: number) => s.teams.find((t) => t.id === id)!;
  const towers = cols
    .map(({ team: t, group }) => {
      const shown = open(group);
      const total = t.award + t.athena;
      return `<div class="rv-col${shown ? '' : ' covered'}" data-team="${t.teamId}">
        <span class="rv-award">${shown && total > 0 ? `+${total}` : ''}</span>
        ${shown && t.athena > 0 ? `<span class="rv-athena">아테나의 가호 +${t.athena}</span>` : ''}
        <div class="rv-stack">${shown ? slices(total) : ''}</div>
        ${shown ? '' : '<div class="rv-cloth">?</div>'}
      </div>`;
    })
    .join('');
  const names = cols
    .map(({ team: t, group }) => {
      const shown = open(group);
      const tm = team(t.teamId);
      return `<div class="rv-name${shown ? '' : ' covered'}" data-team="${t.teamId}">
        <span class="rv-rank">${rankLabel(rv, group)}</span>
        <span class="rv-team"><span class="swatch" style="background:${shown ? tm.color : 'transparent'}"></span><b>${shown ? esc(tm.name) : '?'}</b></span>
      </div>`;
    })
    .join('');
  const done = rv.shown === rv.groups.length && anim === null;
  return `<div class="reveal" style="--cols:${cols.length};--slice:${sliceVh(rv)}vh">
    <div class="rv-chest" aria-hidden="true"></div>
    <header class="rv-head">
      <div><p class="rv-place">${info.place} · ${info.game}</p><h1>드라크마를 나눕니다</h1></div>
      <p class="rv-left">남은 금화 <b>${GAME_POOLS[rv.voyage] - paid}</b> / ${GAME_POOLS[rv.voyage]}</p>
    </header>
    <div class="rv-towers">${towers}</div>
    <div class="rv-names">${names}</div>
    ${done && rv.toReserve > 0 ? reserveNote(rv) : ''}
  </div>`;
}

const reserveNote = (rv: Reveal) => `<p class="rv-note">동점으로 남은 ${rv.toReserve}개는 포세이돈의 보물고로 돌아갑니다</p>`;

/** 방금 공개한 묶음의 움직임. 끝나는 시각(ms, 지금 기준)을 돌려준다 */
export function playReveal(root: ParentNode, s: AppState, index: number): number {
  const rv = s.live.reveal!;
  const box = root.querySelector<HTMLElement>('.reveal');
  if (!box) return 0;
  const g = rv.groups[index];
  const last = index === rv.groups.length - 1;
  const sch = groupSchedule(g, last);
  const arc = revealMode(g) === 'arc';
  const at = (ms: number, fn: () => void) => setTimeout(fn, ms);
  const colOf = (id: number) => box.querySelector<HTMLElement>(`.rv-col[data-team="${id}"]`)!;
  const nameOf = (id: number) => box.querySelector<HTMLElement>(`.rv-name[data-team="${id}"]`)!;

  // 1위 직전: 덮개가 떨린다
  if (last) {
    for (const t of g.teams) {
      colOf(t.teamId)
        .querySelector('.rv-cloth')
        ?.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-2deg)' }, { transform: 'rotate(2deg)' }, { transform: 'rotate(0)' }], { duration: 160, iterations: DRUMROLL_MS / 160 });
    }
  }

  // 덮개 걷기 + 이름 공개 + 남은 금화 줄이기
  at(sch.unveilAt, () => {
    const left = box.querySelector('.rv-left b');
    if (left) left.textContent = String(Number(left.textContent) - g.teams.reduce((a, t) => a + t.award, 0));
    for (const t of g.teams) {
      const col = colOf(t.teamId);
      col.classList.remove('covered');
      col.classList.add('now');
      col.querySelector('.rv-cloth')?.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-6vh)', opacity: 0 }], { duration: UNVEIL_MS, easing: 'ease-in', fill: 'forwards' });
      const nm = nameOf(t.teamId);
      const tm = s.teams.find((x) => x.id === t.teamId)!;
      nm.classList.remove('covered');
      nm.querySelector<HTMLElement>('.swatch')!.style.background = tm.color;
      nm.querySelector('b')!.textContent = tm.name;
    }
  });

  for (const t of sch.teams) {
    const rt = g.teams.find((x) => x.teamId === t.teamId)!;
    const col = colOf(t.teamId);
    const stack = col.querySelector<HTMLElement>('.rv-stack')!;
    const label = col.querySelector<HTMLElement>('.rv-award')!;
    let count = 0;
    const add = (n: number) => {
      stack.insertAdjacentHTML('beforeend', slices(n));
      count += n;
      label.textContent = `+${count}`;
    };

    if (arc) {
      // 금화 조각을 비행 수에 고르게 나눠 싣는다 (최대 12번 비행)
      const n = t.landings.length;
      t.landings.forEach((land, k) => {
        const chunk = Math.floor(((k + 1) * rt.award) / n) - Math.floor((k * rt.award) / n);
        coinToSlot(box, stack, count + Math.floor(((k + 0.5) * rt.award) / n), land - FLIGHT_MS);
        at(land, () => {
          add(chunk);
          stack.lastElementChild?.animate([{ transform: 'scaleY(0.4)' }, { transform: 'scaleY(1)' }], { duration: 180, easing: BOUNCE });
        });
      });
    } else if (rt.award > 0) {
      // 탑이 한 번에 솟아오르고 숫자가 올라간다
      const start = sch.unveilAt + UNVEIL_MS;
      at(start, () => {
        stack.insertAdjacentHTML('beforeend', slices(rt.award));
        count = rt.award;
        stack.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: RISE_MS, easing: SPRING });
        const t0 = performance.now();
        const tick = (now: number) => {
          const p = Math.min((now - t0) / RISE_MS, 1);
          label.textContent = `+${Math.round(p * rt.award)}`;
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }

    // 아테나의 가호: 게임 금화 뒤에 따로 날아온다
    if (t.athenaLandings.length > 0) {
      at(t.athenaLandings[0] - FLIGHT_MS - 300, () => {
        col.insertAdjacentHTML('beforeend', `<span class="rv-athena">아테나의 가호 +${rt.athena}</span>`);
      });
      t.athenaLandings.forEach((land, k) => {
        coinToSlot(box, stack, rt.award + k, land - FLIGHT_MS);
        at(land, () => add(1));
      });
    }
  }

  if (last && rv.toReserve > 0) at(sch.endAt, () => box.insertAdjacentHTML('beforeend', reserveNote(rv)));
  return sch.endAt;
}

/** 보물고 → 탑의 slot번째 조각 자리로 포물선 비행 */
function coinToSlot(box: HTMLElement, stack: HTMLElement, slot: number, delay: number) {
  const st = stack.getBoundingClientRect();
  const slicePx = (parseFloat(getComputedStyle(box).getPropertyValue('--slice')) * innerHeight) / 100;
  flyCoin(box, centerOf(box.querySelector('.rv-chest')!), { x: st.left + st.width / 2, y: st.bottom - (slot + 0.5) * slicePx }, delay);
}
