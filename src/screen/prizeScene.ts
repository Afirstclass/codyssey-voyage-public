// 상품 공개 장면 (D70): 시상대 뒤 진행자가 Space를 누를 때마다 꼴찌 순위부터 카드가 두구두구 → 뒤집힘.
// 1~3위 카드는 크게 가운데(2·1·3 순), 나머지는 위쪽에 작게. 다 공개하면 모든 배가 받는 공통 상품
import { commonItems, drumMs, parsePrizeTable, prizeImage, specialItems } from '../games/prizes';
import { activeTeams, prizeOrder } from '../state/actions';
import type { AppState } from '../state/types';
import { esc } from '../host/panels';

/** 카드가 뒤집히는 애니메이션 길이 (styles.css card-flip과 맞춤) */
const FLIP_MS = 900;

/** 다음으로 다시 그려야 할 시각까지 남은 ms (두구두구가 끝나 카드가 뒤집히는 순간). 없으면 null */
export function prizeRedrawIn(s: AppState, now: number): number | null {
  const pr = s.live.prizeReveal;
  const g = pr && prizeOrder(s)[pr.shown - 1];
  if (!pr || !g) return null;
  const left = pr.at + drumMs(g.rank) - now;
  return left > 0 ? left : null;
}

/** 상품 사진 + 이름 묶음 */
function itemFigures(items: string[]): string {
  return items
    .map((it) => {
      const src = prizeImage(it);
      return `<figure>${src ? `<img src="${src}" alt="">` : ''}<figcaption>${esc(it)}</figcaption></figure>`;
    })
    .join('');
}

export function prizeView(s: AppState, now: number): string {
  const pr = s.live.prizeReveal!;
  const t = parsePrizeTable(s.settings.prizeTable ?? '');
  const order = prizeOrder(s);
  const teams = activeTeams(s);
  const tag = (id: number) => {
    const tm = teams.find((x) => x.id === id)!;
    return `<span class="pc-team"><span class="swatch" style="background:${tm.color}"></span>${esc(tm.name)}</span>`;
  };

  const card = (i: number) => {
    const g = order[i];
    // 상태: 아직(뒷면) / 두구두구 중(떨림) / 방금 뒤집힘(애니메이션) / 공개됨
    const latest = i === pr.shown - 1;
    const age = now - pr.at - drumMs(g.rank);
    const state = i >= pr.shown ? 'back' : latest && age < 0 ? 'drum' : latest && age < FLIP_MS ? 'flipping' : 'open';
    const pics = itemFigures(specialItems(t, g.rank));
    return `<div class="pcard ${state} ${g.rank <= 3 ? `big r${g.rank}` : ''}">
      <div class="inner">
        <div class="face back"><b>${g.rank}<small>위</small></b>${state === 'drum' ? '<span class="drum">두구두구…</span>' : ''}</div>
        <div class="face front"><p class="pc-rank">${g.rank}위${g.teamIds.length > 1 ? ' · 공동' : ''}</p>
          <div class="pc-teams">${g.teamIds.map(tag).join('')}</div>
          ${pics ? `<div class="pc-items">${pics}</div>` : '<p class="pc-none">공통 선물</p>'}</div>
      </div></div>`;
  };

  // 큰 카드: 2·1·3위 순서로 가운데 줄, 작은 카드: 4위부터 순서대로 위쪽
  const idx = order.map((_, i) => i);
  const top = idx.filter((i) => order[i].rank <= 3).sort((a, b) => [2, 1, 3].indexOf(order[a].rank) - [2, 1, 3].indexOf(order[b].rank));
  const rest = idx.filter((i) => order[i].rank > 3).sort((a, b) => order[a].rank - order[b].rank);

  const common = commonItems(t);
  const finale =
    pr.shown > order.length && common.length
      ? `<div class="prize-common"><p>참가한 모든 배에게</p><div class="pc-items">${itemFigures(common)}</div></div>`
      : '';

  return `<div class="prize-stage temple">
    <div class="pediment"><small aria-hidden="true">DONA</small><h1>상품 공개</h1></div>
    <div class="column left" aria-hidden="true"></div><div class="column right" aria-hidden="true"></div>
    <div class="prize-rest">${rest.map(card).join('')}</div>
    <div class="prize-top">${top.map(card).join('')}</div>
    ${finale}
  </div>`;
}
