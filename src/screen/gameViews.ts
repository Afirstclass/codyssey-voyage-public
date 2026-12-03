// 스크린 창의 게임 화면 (명세 4-3). 이벤트 화면은 eventScene.ts
import type { VoyageId } from '../engine/ledger';
import { CAULDRON_MS, cauldronPlan } from '../games/draw';
import { boardRows, charadesCategories, openCategories, questionCount, ZOOM_POINTS, ZOOM_STAGE_NAMES, zoomStages } from '../games/logic';
import { activeTeams, gameRules, standings } from '../state/actions';
import { VOYAGE_INFO } from '../state/phases';
import type { AppState } from '../state/types';
import { esc } from '../host/panels';
import { ringHtml, timerHtml } from './timerView';

/** 진행 중인 게임 화면. 게임 단계가 아니거나 이미 확정됐으면 null.
 * 화면 배경은 그 항해의 명화 컷신 그림을 흐리고 어둡게 깐다 (.game-screen::before) */
export function gameView(s: AppState): string | null {
  const html = gameBody(s);
  const v = s.live.game?.voyage;
  return html && v ? html.replace('<div class="game-screen', `<div style="--art:url('assets/art/${v}.jpg')" class="game-screen`) : html;
}

/** 규칙 목록 <li>들. 마지막 줄(금화)은 금색으로 강조 (진행자 창도 같이 씀) */
export function rulesHtml(s: AppState, v: VoyageId): string {
  const lines = gameRules(s, v);
  return lines.map((l, i) => `<li${i === lines.length - 1 ? ' class="coins"' : ''}>${l}</li>`).join('');
}

function gameBody(s: AppState): string | null {
  const g = s.live.game;
  if (!g || g.voyage !== s.phase || s.games[g.voyage].confirmed) return null;
  const info = VOYAGE_INFO[g.voyage];

  if (g.step === 'ready' && !(g.voyage === 'voyage2' && g.index > 0)) {
    return `<div class="game-screen intro"><p class="place">${info.place}</p><h1>${info.game}</h1><ul class="rules">${rulesHtml(s, g.voyage)}</ul></div>`;
  }
  // 몸으로 말해요 다음 팀 솥 추첨 (D69)
  if (g.voyage === 'voyage2' && g.step === 'draw' && g.draw) return cauldronView(s, g.draw, g.teamId!);
  // 몸으로 말해요 분야판 (D54): 팀이 분야를 고르는 동안, 그리고 다음 팀을 기다리는 동안
  if (g.voyage === 'voyage2' && (g.step === 'pick' || (g.step === 'ready' && g.index > 0))) return categoryBoard(s, g);
  if (g.step === 'done' || g.step === 'ready') {
    return `<div class="game-screen intro"><p class="place">${info.place}</p><h1>${g.step === 'done' ? '모든 문제가 끝났습니다' : '다음 팀을 기다리는 중'}</h1><p class="rule">${g.step === 'done' ? '결과를 집계하고 있습니다' : ''}</p></div>`;
  }

  const count = questionCount(s, g.voyage);
  const num = `<p class="qnum">문제 ${g.index + 1} / ${count}</p>`;

  switch (g.voyage) {
    case 'voyage1': {
      const q = s.questions.zoom[g.index];
      const f = zoomStages(q)[g.stage];
      const revealed = g.step === 'reveal';
      // 단계 표시: 어려움 3점 · 보통 2점 · 쉬움 1점, 지금 단계 강조 (지난 단계는 흐리게). 정답 공개 때는 타이머와 함께 걷는다
      const stages = ZOOM_STAGE_NAMES.map((name, i) => `<li class="${i === g.stage ? 'on' : i < g.stage ? 'past' : ''}">${name}<b>${ZOOM_POINTS[i]}점</b></li>`).join('');
      return `<div class="game-screen zoom">
        <header>${num}${revealed ? '' : `<ol class="zoom-stages">${stages}</ol>${ringHtml(g.timer)}`}</header>
        <div class="zoom-frame"><img src="${esc(q.image)}" alt="" class="${revealed ? 'revealed' : ''}"
          style="transform-origin:${f.x * 100}% ${f.y * 100}%; --scale:${f.scale}"></div>
        <p class="answer ${revealed ? 'show' : ''}">${revealed ? esc(q.answer) : ''}</p>
      </div>`;
    }
    case 'voyage2': {
      const t = s.teams.find((x) => x.id === g.teamId)!;
      const flashAge = g.flash ? Date.now() - g.flash.at : Infinity;
      const flash =
        flashAge < 1000
          ? `<div class="flash ${g.flash!.kind}" style="animation-delay:-${flashAge}ms">${{ correct: '맞혔습니다', pass: '패스', invalid: '무효' }[g.flash!.kind]}</div>`
          : '';
      return `<div class="game-screen charades">
        <header><span class="team"><span class="swatch" style="background:${t.color}"></span>${esc(t.name)}<small>맞힌 ${s.games.voyage2.scores[t.id] ?? 0}개</small></span>
          ${ringHtml(g.timer)}</header>
        ${g.category ? `<p class="category">${esc(g.category)}</p>` : ''}
        <div class="word">${esc(g.word ?? '제시어를 모두 썼습니다')}</div>${flash}
      </div>`;
    }
    case 'voyage3': {
      const q = s.questions.song[g.index];
      const revealed = g.step === 'reveal';
      // 들려준 길이(예: 0.3초)를 크게. 재생하는 동안만 물결이 퍼진다 (data-at이 바뀌면 다시 그려져 애니메이션이 새로 돈다)
      const clip = g.clip;
      const playing = revealed || (clip && Date.now() - clip.at < clip.sec * 1000 + 600);
      return `<div class="game-screen song">
        <header>${num}${revealed ? '' : ringHtml(g.timer)}</header>
        <div class="siren ${playing ? `playing ${revealed ? 'step-reveal' : 'step-clip'}` : ''}" data-at="${clip?.at ?? ''}"><span></span><span></span><span></span>${
          // 정답 공개 때는 '세이렌의 노래' 대신 앨범 표지(D69)가 물결 가운데에 떠오른다
          revealed && q.image ? `<img class="song-cover" src="${esc(q.image)}" alt="">` : '<b>세이렌의 노래</b>'
        }</div>
        <p class="clip-len">${revealed ? '' : clip ? `${clip.sec.toFixed(1)}<small>초</small>` : '<small>잘 들어 보세요</small>'}</p>
        <p class="answer ${revealed ? 'show' : ''}">${revealed ? esc(q.answer) : ''}</p>
      </div>`;
    }
    case 'voyage4': {
      const q = g.revival ? s.questions.oxRevival[0] : s.questions.ox[g.index];
      const revealed = g.step === 'reveal';
      const side = (k: 'O' | 'X') => `<div class="ox-half ${k}${revealed ? (q.answer === k ? ' right' : ' wrong') : ''}"><span>${k}</span></div>`;
      return `<div class="game-screen ox${revealed ? ' revealed' : ''}">
        <div class="ox-halves">${side('O')}${side('X')}</div>
        <header>${g.revival ? '<p class="qnum revival">패자부활</p>' : num}</header>
        <div class="ox-panel">
          <p class="ox-q">${esc(q.text)}</p>
          ${revealed ? `<p class="ox-verdict ${q.answer}">정답 ${q.answer}</p>${q.note ? `<p class="ox-note">${esc(q.note)}</p>` : ''}` : `<div class="ox-count">${timerHtml(g.timer)}</div>`}
        </div>
      </div>`;
    }
  }
}

/**
 * 키르케의 마법 솥 (D69). 솥 위에 남은 팀 이름 거품이 떠다니다 시간표(cauldronPlan)대로 하나씩 터지고,
 * 마지막 거품이 가운데로 떠올라 부푼다. 움직임은 모두 CSS 애니메이션 지연(--pop·--rise)으로 그려서
 * 추첨 동안 HTML이 바뀌지 않는다. CAULDRON_MS가 지나면(또는 진행자가 건너뛰면) 당첨 팀 이름판으로 바뀐다
 */
function cauldronView(s: AppState, draw: { ids: number[]; at: number }, target: number): string {
  const team = (id: number) => s.teams.find((t) => t.id === id)!;
  const winner = team(target);
  const pot = `<svg class="pot" viewBox="0 0 400 260" aria-hidden="true">
      <defs><radialGradient id="brew" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#b8ff9c"/><stop offset=".55" stop-color="#3fbf6a"/><stop offset="1" stop-color="#1d5e3a"/></radialGradient>
      <linearGradient id="iron" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3a3530"/><stop offset="1" stop-color="#0f0d0b"/></linearGradient></defs>
      <path class="flame" d="M120 250 Q140 200 160 250 Q180 190 200 250 Q220 185 240 250 Q260 200 280 250Z"/>
      <path d="M40 70 Q30 210 200 225 Q370 210 360 70Z" fill="url(#iron)" stroke="#e8b64c55" stroke-width="3"/>
      <ellipse cx="200" cy="70" rx="168" ry="30" fill="url(#brew)"/>
      <ellipse cx="200" cy="70" rx="168" ry="30" fill="none" stroke="#e8b64c" stroke-width="6"/>
    </svg>`;
  const head = `<p class="place">키르케의 마법 솥</p><h1>다음 차례는…</h1>`;
  if (Date.now() - draw.at >= CAULDRON_MS) {
    return `<div class="game-screen cauldron done">${head}<div class="pot-stage">${pot}
      <div class="winner" style="--c:${winner.color}"><span class="swatch" style="background:${winner.color}"></span>${esc(winner.name)}</div>
      <p class="cat-turn">앞으로 나와 분야를 고르세요</p></div></div>`;
  }
  const plan = cauldronPlan(draw.ids, target);
  const popAt = new Map(plan.pops.map((p) => [p.id, p.at]));
  // 슬로우모션 대결에 남는 라이벌 (마지막에 터지는 거품). 당첨 거품은 오른쪽, 라이벌은 왼쪽으로 모인다
  const rival = plan.pops.at(-1)?.id;
  // 거품 자리: 솥 위 세 줄(위로 갈수록 좁게). 팀 번호 순서대로 채운다
  const n = draw.ids.length;
  const perRow = Math.ceil(n / 3);
  const bubbles = draw.ids
    .map((id, k) => {
      const row = Math.floor(k / perRow);
      const inRow = Math.min(perRow, n - row * perRow);
      const col = k % perRow;
      const x = 50 + (col - (inRow - 1) / 2) * (62 / perRow) * (1 - row * 0.12);
      const y = 52 - row * 17;
      const t = team(id);
      const timing = id === target ? `--rise:${plan.rise}ms` : `--pop:${popAt.get(id)}ms`;
      const final = id === target || id === rival;
      const cls = `${id === target ? 'win' : ''} ${final ? 'final' : ''}`;
      return `<li class="bubble ${cls}" style="--x:${x}%;--y:${y}%;--c:${t.color};--bob:${(k * 0.37) % 1.6}s;${timing};--side:${id === target ? 1 : -1}"><span>${esc(t.name)}</span></li>`;
    })
    .join('');
  // --duel은 game-screen이 아니라 안쪽에 둔다 (gameView가 game-screen에 배경 style을 따로 붙이므로)
  const duel = `style="--duel:${plan.duel}ms"`;
  return `<div class="game-screen cauldron">${head}<div class="pot-stage" ${duel}>${pot}<ul class="bubbles">${bubbles}</ul></div><div class="vignette" ${duel}></div></div>`;
}

/** 분야판 (D54): 분야 칸마다 고른 팀의 색·이름을 표시. pick 단계면 지금 고르는 팀을 위에 보여 준다 */
function categoryBoard(s: AppState, g: NonNullable<AppState['live']['game']>): string {
  const picks = g.picks ?? {};
  const open = openCategories(s.questions.charades, picks, g.usedWords);
  const chooser = g.step === 'pick' ? s.teams.find((t) => t.id === g.teamId) : null;
  const cats = charadesCategories(s.questions.charades);
  const tiles = cats
    .map((c) => {
      const owner = s.teams.find((t) => t.id === picks[c]);
      const cls = owner ? 'taken' : open.includes(c) ? '' : 'closed';
      return `<li class="cat ${cls}" style="${owner ? `--team:${owner.color}` : ''}"><b>${esc(c)}</b>${owner ? `<span><i class="swatch" style="background:${owner.color}"></i>${esc(owner.name)}</span>` : ''}</li>`;
    })
    .join('');
  const head = chooser
    ? `<p class="cat-turn"><span class="swatch" style="background:${chooser.color}"></span>${esc(chooser.name)} 차례 · 분야를 고르세요</p>`
    : `<p class="cat-turn">다음 팀을 기다리는 중</p>`;
  return `<div class="game-screen cats"><h1>분야 선착순</h1>${head}<ul class="cat-board ${cats.length > 10 ? 'dense' : ''}">${tiles}</ul></div>`;
}

/**
 * 항해 일지: 화면 오른쪽 반투명 양피지. 진행자가 D로 켜고 끈다 (모든 장면).
 * 확대 사진·몸으로 말해요·노래 퀴즈 진행 중(결과 확정 전)에는 그 게임의 팀별 점수, 그 밖의 장면에서는 전체 금화 순위.
 * coins: 금화 순위에 쓸 상태 (스크린이 연출 중 붙잡아 둔 상태를 넘겨 결과가 먼저 드러나지 않게). 꺼져 있으면 ''
 */
export function logbookHtml(s: AppState, coins: AppState = s): string {
  if (!s.live.logbook) return '';
  const g = s.live.game;
  const teams = activeTeams(s);
  const ol = teams.length > 10 ? '<ol class="dense">' : '<ol>';
  const row = (id: number, rank: number, score: number) => {
    const t = teams.find((x) => x.id === id);
    if (!t) return '';
    return `<li data-team="${t.id}" class="${rank <= 3 && score > 0 ? `top${rank}` : ''}">
        <span class="rank">${rank}</span><span class="swatch" style="background:${t.color}"></span>
        <span class="name">${esc(t.name)}</span><span class="score">${score}</span></li>`;
  };
  const inGame = g && g.voyage !== 'voyage4' && g.voyage === s.phase && !s.games[g.voyage].confirmed;
  if (inGame) {
    const rows = boardRows(s.games[g.voyage].scores, teams.map((t) => t.id)).map((r) => row(r.id, r.rank, r.score)).join('');
    return `<p class="lb-title">항해 일지</p><p class="lb-sub">${VOYAGE_INFO[g.voyage].place} · ${VOYAGE_INFO[g.voyage].scoreLabel}</p>${ol}${rows}</ol>`;
  }
  const rows = standings(coins).map((r) => row(r.id, r.rank, r.coins)).join('');
  return `<p class="lb-title">항해 일지</p><p class="lb-sub">전체 드라크마</p>${ol}${rows}</ol>`;
}
