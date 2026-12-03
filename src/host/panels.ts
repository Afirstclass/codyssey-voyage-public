// 진행자 창 탭별 화면 (HTML 문자열). 클릭은 data-act, 입력은 data-input/data-change로 host.ts가 처리
import { GAME_POOLS, VOYAGES, type VoyageId } from '../engine/ledger';
import { activeTeams, previewVoyage, prizeOrder, standings, teamName } from '../state/actions';
import { payoutTable } from '../engine/payout';
import { MAX_TEAMS, MIN_TEAMS } from '../state/initial';
import { nextPhase, PHASE_LABEL, VOYAGE_INFO, voyageOf } from '../state/phases';
import { formatQuestions, type QuestionKind } from '../state/questions';
import { ZOOM_POINTS, ZOOM_STAGE_NAMES, type ZoomFocus } from '../games/logic';
import { PHASES, type AppState } from '../state/types';
import { isReal } from '../state/store';
import { currentScript, SCRIPT_SCENES, scriptLines } from './script';
import { commonItems, parsePrizeTable, specialItems } from '../games/prizes';

export type Tab = 'run' | 'result' | 'teams' | 'events' | 'questions' | 'log' | 'settings';

export interface HostUi {
  tab: Tab;
  emergency: boolean;
  /** 결과 입력 탭에서 보고 있는 구간 */
  voyage: VoyageId;
  /** 문제 편집 탭에서 저장 전 텍스트 */
  drafts: Partial<Record<QuestionKind, string>>;
  /** 문제 편집 탭 확대 위치 고르기: 고르는 문제 번호와 아직 저장 안 한 값 */
  pick: { index: number; stage: number; focus: ZoomFocus } | null;
  notice: string;
  /** 다른 진행자 창이 이미 열려 있으면 true (두 창이 저장을 서로 덮어쓴다) */
  dupHost: boolean;
  /** 행사 전 점검 결과 (설정 단계 진행 탭). null이면 아직 안 함 */
  check: { running: boolean; total: number; missing: string[]; screen: boolean } | null;
  /** 진행 탭 대본을 펼쳐 두었는지 */
  scriptOpen: boolean;
}

/** 사용자 입력(팀명 등)을 HTML에 넣기 전 이스케이프 */
export const esc = (x: unknown) =>
  String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const swatch = (color: string) => `<span class="swatch" style="background:${color}"></span>`;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** 상단 바: 지금 Space가 할 일 (결과 발표 → 배 전진 대기 → 다음 단계) */
function barHint(s: AppState): string {
  const rv = s.live.reveal;
  if (rv?.started === false) return '결과 발표 준비됨 · 발표 시작';
  if (rv) return `결과 발표 ${rv.shown}/${rv.groups.length} · ${rv.shown < rv.groups.length ? '다음 배 공개' : '바다로 돌아가기'}`;
  if (s.live.payoutPending) return '배 전진·순위판 갱신';
  return `다음: ${PHASE_LABEL[nextPhase(s.phase)]}`;
}

/** 진행 탭 결과 발표 목록 (D64): 공개할 순서(꼴찌부터)와 팀·금화를 미리 보고 Space로 넘긴다 */
export function revealPanel(s: AppState): string {
  const rv = s.live.reveal;
  if (!rv && !s.live.payoutPending) return '';
  if (!rv) return `<div class="game"><h3>결과 발표 끝</h3><p>스크린의 배는 아직 제자리입니다. <kbd>Space</kbd>를 누르면 배가 전진하고 순위판이 바뀝니다.</p></div>`;
  const started = rv.started !== false;
  const rows = rv.groups
    .map((g, i) => {
      const state = !started ? '대기' : i < rv.shown ? '공개됨' : i === rv.shown ? '다음' : '대기';
      const teams = g.teams.map((t) => `${esc(teamName(s, t.teamId))} <b class="gold">+${t.award}</b>${t.athena ? ` <span class="muted">(아테나 +${t.athena})</span>` : ''}`).join(', ');
      return `<tr class="${state === '다음' ? 'next' : state === '공개됨' ? 'done' : ''}"><td class="num">${g.rank}위</td><td>${teams}</td><td>${state}</td></tr>`;
    })
    .join('');
  const hint = !started ? '스크린에는 아직 안 뜹니다. 순위를 확인하고 Space로 발표를 시작하세요.' : rv.shown < rv.groups.length ? 'Space: 다음 순위 공개 (꼴찌부터)' : 'Space: 발표를 닫고 바다로 돌아갑니다 (배는 한 번 더 누르면 전진)';
  return `<div class="game"><h3>${VOYAGE_INFO[rv.voyage].game} 결과 발표</h3><p class="muted">${hint}</p>
    <table class="grid reveal-list"><thead><tr><th>순위</th><th>팀 · 받는 금화</th><th>상태</th></tr></thead><tbody>${rows}</tbody></table>
    ${rv.toReserve ? `<p class="muted">동점 나머지 ${rv.toReserve}개는 예비금으로</p>` : ''}</div>`;
}

export function header(s: AppState, totalOk: boolean, saveFailed: boolean, total: number): string {
  return `
  <header class="bar">
    <div class="bar-phase">
      <strong>${PHASE_LABEL[s.phase]}</strong>
      <span class="muted">${barHint(s)} <kbd>Space</kbd></span>
    </div>
    <div class="bar-clock" id="clock"></div>
    <div class="bar-right">
      ${totalOk ? '' : `<span class="alert">금화 총량 ${total}개 (240이어야 함)</span>`}
      ${isReal(localStorage) ? '' : '<span class="alert">테스트 모드</span>'}
      ${saveFailed ? '<span class="alert">자동 저장 실패: 백업을 내보내세요</span>' : ''}
      <button data-act="board" class="${s.live.logbook ? 'on' : ''}">항해 일지 ${s.live.logbook ? '켜짐' : '꺼짐'} <kbd>D</kbd></button>
      <button data-act="bgm" class="${s.settings.bgmOn ? 'on' : ''}">BGM ${s.settings.bgmOn ? '켜짐' : '꺼짐'} <kbd>M</kbd></button>
      <input type="range" min="0" max="1" step="0.05" value="${s.settings.bgmVolume}" data-change="volume" aria-label="BGM 볼륨">
    </div>
  </header>`;
}

export function tabs(ui: HostUi): string {
  const list: [Tab, string][] = [
    ['run', '진행'],
    ['result', '결과 입력'],
    ['teams', '팀 관리'],
    ['events', '이벤트'],
    ['questions', '문제 편집'],
    ['log', '로그'],
    ['settings', '설정'],
  ];
  return `<nav class="tabs">${list.map(([t, label]) => `<button data-act="tab" data-tab="${t}" class="${ui.tab === t ? 'active' : ''}">${label}</button>`).join('')}</nav>`;
}

/** 진행 탭 맨 위 대본: 지금 장면의 멘트. 접으면 한 줄로 줄어든다 (스크린에는 안 나감) */
function scriptBox(s: AppState, open: boolean): string {
  const sc = currentScript(s);
  if (!sc.text) return '';
  return `<div class="script ${open ? '' : 'closed'}">
    <button data-act="script" class="script-toggle" aria-expanded="${open}">대본 ${open ? '접기' : '펼치기'}</button>
    <span class="muted">${esc(sc.label)}</span>
    ${
      open
        ? // '!' 줄(박수·함성 유도)은 금색 '▶' 줄로 따로 보여 준다
          `<p class="script-text">${scriptLines(sc.text)
            .map((l) => (l.cue ? `<span class="cue">▶ ${esc(l.text)}</span>` : esc(l.text)))
            .join('<br>')}</p>`
        : ''
    }
  </div>`;
}

/** 진행 탭 기본 (게임·이벤트 조작은 game 영역에 끼워 넣는다) */
export function runPanel(s: AppState, game: string, scriptOpen = true): string {
  const v = voyageOf(s.phase);
  return `
  <section class="run">
    ${scriptBox(s, scriptOpen)}
    <div class="run-head">
      <button data-act="prev">이전 단계</button>
      <h2>${PHASE_LABEL[s.phase]}</h2>
      <button data-act="next" class="primary">다음 단계 <kbd>Space</kbd></button>
    </div>
    ${v && s.phase.startsWith('voyage') ? `<p class="muted">${VOYAGE_INFO[v].place} · ${VOYAGE_INFO[v].game}${s.games[v].confirmed ? ' · 결과 확정됨' : ''}</p>` : ''}
    ${game}
  </section>`;
}

/** 결과 입력. inline이면 진행 탭에 게임이 끝난 그 구간만 바로 보여 준다 (구간 선택 버튼 없이) */
export function resultPanel(s: AppState, ui: HostUi, inline = false): string {
  const v = ui.voyage;
  const info = VOYAGE_INFO[v];
  const done = s.games[v].confirmed;
  const p = previewVoyage(s, v);
  const isOx = v === 'voyage4';

  const inputs = activeTeams(s)
    .map(
      (t) => `
      <tr>
        <td>${swatch(t.color)} ${esc(t.name)}</td>
        <td><input id="score-${v}-${t.id}" class="num" inputmode="numeric" data-input="score" data-voyage="${v}" data-team="${t.id}"
          value="${s.games[v].scores[t.id] ?? ''}" ${done ? 'disabled' : ''} aria-label="${esc(t.name)} ${info.scoreLabel}">
          ${isOx ? `<span class="muted">/ ${t.members}명</span>` : ''}</td>
      </tr>`,
    )
    .join('');

  const preview = p.rows
    .map(
      (r) => `
      <tr>
        <td class="num">${r.rank}</td>
        <td>${esc(teamName(s, r.teamId))}</td>
        <td class="num">${r.raw}</td>
        <td class="num gold">${r.award}${p.athenaTeamId === r.teamId ? ' <span class="muted">+2 아테나</span>' : ''}</td>
      </tr>`,
    )
    .join('');

  return `
  <section class="result">
    ${inline ? `<h3>${info.game} 결과 <span class="muted">확인 후 확정하세요</span></h3>` : ''}
    <div class="seg" ${inline ? 'hidden' : ''}>${VOYAGES.map((x) => `<button data-act="voyage" data-voyage="${x}" class="${x === v ? 'active' : ''}">${VOYAGE_INFO[x].game}${s.games[x].confirmed ? ' (확정)' : ''}</button>`).join('')}</div>
    <div class="cols">
      <table class="grid">
        <thead><tr><th>팀</th><th>${info.scoreLabel}</th></tr></thead>
        <tbody>${inputs}</tbody>
      </table>
      <div>
        <table class="grid">
          <thead><tr><th>순위</th><th>팀</th><th>${isOx ? '생존' : '점수'}</th><th>지급</th></tr></thead>
          <tbody>${preview}</tbody>
        </table>
        <p class="muted">풀 ${GAME_POOLS[v]}개${p.toReserve ? ` · 동점 나머지 ${p.toReserve}개는 예비금으로` : ''}${isOx ? ' · 순위는 생존 비율(생존자 ÷ 인원)' : ''}</p>
        ${done ? '<p class="ok">확정되어 스크린에 반영되었습니다. 고치려면 로그에서 되돌리세요.</p>' : `<button data-act="confirm" data-voyage="${v}" class="primary big">결과 확정</button><p class="muted">확정해도 스크린에는 바로 뜨지 않습니다. 진행 탭에서 순위를 확인하고 발표를 시작하세요.</p>`}
      </div>
    </div>
  </section>`;
}

export function teamsPanel(s: AppState): string {
  const options = Array.from({ length: MAX_TEAMS - MIN_TEAMS + 1 }, (_, i) => MIN_TEAMS + i);
  const active = activeTeams(s);
  const rows = s.teams
    .map(
      (t) => `
      <tr class="${t.active ? '' : 'inactive'}">
        <td>${swatch(t.color)}</td>
        <td><input id="name-${t.id}" maxlength="12" data-change="name" data-team="${t.id}" value="${esc(t.name)}" aria-label="${t.id}번 팀 이름" ${t.active ? '' : 'disabled'}></td>
        <td><input id="members-${t.id}" class="num" inputmode="numeric" data-input="members" data-team="${t.id}" value="${t.members}" aria-label="${t.id}번 팀 인원" ${t.active ? '' : 'disabled'}></td>
        <td class="num gold">${s.ledger.coins[t.id]}</td>
        <td>${
          t.active
            ? `<button data-act="adjust" data-team="${t.id}" data-sign="-1">−</button>
               <button data-act="adjust" data-team="${t.id}" data-sign="1">+</button>
               <select data-change="disband" data-team="${t.id}" aria-label="해체 후 합칠 팀">
                 <option value="">해체…</option>
                 <option value="reserve">금화를 예비금으로</option>
                 ${active.filter((o) => o.id !== t.id).map((o) => `<option value="${o.id}">${esc(o.name)}에 합치기</option>`).join('')}
               </select>`
            : `해체됨 <button data-act="rejoin" data-team="${t.id}">다시 참가</button>`
        }</td>
      </tr>`,
    )
    .join('');
  return `
  <section>
    <label>참가 팀 수
      <select data-change="teamCount">
        ${options.map((n) => `<option ${n === active.length ? 'selected' : ''}>${n}</option>`).join('')}
      </select>
    </label>
    <span class="muted">진행 중에 늘리면 해체한 팀부터 다시 참가하고 새 팀은 금화 0개로 시작합니다. 줄일 때는 뺄 팀을 "해체…"로 고르세요. 아직 확정하지 않은 게임의 지급표는 확정 시점의 팀 수로 계산합니다.</span>
    <table class="grid">
      <thead><tr><th>색</th><th>팀명</th><th>인원</th><th>금화</th><th>조작</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="muted">예비금 ${s.ledger.reserve}개 · 직접 수정한 금화는 예비금에서 나가고 예비금으로 돌아옵니다</p>
  </section>`;
}

export function logPanel(s: AppState, canUndo: boolean): string {
  const rows = [...s.log]
    .reverse()
    .map((l) => {
      const delta = Object.entries(l.delta)
        .map(([id, d]) => `${esc(teamName(s, Number(id)))} ${signed(d)}`)
        .join(', ');
      return `<tr><td class="num">${l.time}</td><td>${PHASE_LABEL[l.phase]}</td><td>${esc(l.text)}</td><td>${delta}</td></tr>`;
    })
    .join('');
  return `
  <section>
    <div class="row">
      <button data-act="undo" ${canUndo ? '' : 'disabled'}>마지막 조작 되돌리기 <kbd>Ctrl+Z</kbd></button>
      <button data-act="export">백업 내보내기</button>
      <label class="file">백업 불러오기 <input type="file" accept="application/json,.json" data-change="import"></label>
    </div>
    <table class="grid log-table">
      <thead><tr><th>시각</th><th>단계</th><th>내용</th><th>금화 변동</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4" class="muted">아직 기록이 없습니다</td></tr>'}</tbody>
    </table>
  </section>`;
}

export function settingsPanel(s: AppState, extra: string): string {
  const n = activeTeams(s).length;
  // 풀 50(항해1·3·4)과 풀 70(항해2) 두 가지 지급표를 순위별로 편집
  const editor = [50, 70]
    .map((pool) => {
      const key = `${n}-${pool}`;
      const table = s.payoutOverrides[key] ?? payoutTable(n, pool);
      const used = VOYAGES.filter((v) => GAME_POOLS[v] === pool).map((v) => VOYAGE_INFO[v].game).join(', ');
      return `<tr>
        <td>풀 ${pool}<br><span class="muted">${used}</span>${s.payoutOverrides[key] ? '<br><span class="gold">수정됨</span>' : ''}</td>
        <td>${table.map((x, i) => `<input id="po-${pool}-${i}" class="num po" inputmode="numeric" value="${x}" aria-label="풀 ${pool} ${i + 1}등">`).join('')}</td>
        <td><button data-act="savePayout" data-pool="${pool}">저장</button> <button data-act="resetPayout" data-pool="${pool}" ${s.payoutOverrides[key] ? '' : 'disabled'}>기본값</button></td>
      </tr>`;
    })
    .join('');
  return `
  <section>
    <h3>게임 시간·문제 수·행사 시간</h3>
    <p class="muted">바꾼 값은 다음에 시작하는 타이머·게임부터 적용됩니다. 도는 중인 타이머는 진행 탭의 +10초/−10초로 조절하세요.</p>
    <div class="settings-grid">
      ${(
        [
          ['zoom', '확대 사진 단계당 상의 (초)'],
          ['charades', '몸으로 말해요 팀당 (초)'],
          ['song', '노래 퀴즈 상의 (초)'],
          ['ox', 'OX 카운트다운 (초)'],
          ['treasure', '장기자랑 (초)'],
          ['break', '쉬는 시간 (초)'],
          ['mission', '선원 교류 미션 (초)'],
          ['naming', '팀 이름 정하기 (초)'],
        ] as const
      )
        .map(([k, label]) => `<label>${label} <input type="number" min="5" max="1800" step="5" class="num" data-change="setTime" data-key="${k}" value="${s.settings.times[k]}"></label>`)
        .join('')}
      ${(
        [
          ['zoom', '확대 사진 문제 수', s.questions.zoom.length],
          ['song', '노래 문제 수', s.questions.song.length],
          ['ox', 'OX 문제 수', s.questions.ox.length],
        ] as const
      )
        .map(([k, label, max]) => `<label>${label} <input type="number" min="1" max="${Math.max(1, max)}" class="num" data-change="setCount" data-key="${k}" value="${Math.min(s.settings.counts[k], max)}"> <span class="muted">/ 등록 ${max}</span></label>`)
        .join('')}
      <label>행사 길이 (분) <input type="number" min="10" max="600" step="5" class="num" data-change="sessionMin" value="${s.settings.sessionMin}"></label>
    </div>
    <label class="check"><input type="checkbox" data-change="singleScreen" ${s.settings.singleScreen ? 'checked' : ''}> 단일 화면 모드 (빔프로젝터 고장 시. 이 창에 스크린 화면을 띄우고 H 키로 진행자 화면을 엽니다)</label>
    <details class="fold"><summary>지급표 (${n}팀, 1등부터)${Object.keys(s.payoutOverrides).length ? ' · 수정됨' : ''}</summary>
      <table class="grid payout-edit"><tbody>${editor}</tbody></table>
    </details>
    <details class="fold"><summary>BGM·효과음 파일</summary>${extra}</details>
    <h3>선원 교류 미션 (쉬는 시간 뒤)</h3>
    <div class="settings-grid">
      <label>미션 문구 (스크린) <input id="mission-text" maxlength="60" data-change="missionSetting" data-key="text" value="${esc(s.settings.mission.text)}"></label>
      <label>인정하는 팀 수 <input id="mission-count" type="number" min="1" max="${MAX_TEAMS}" class="num" data-change="missionSetting" data-key="count" value="${s.settings.mission.count}"></label>
      <label>성공 보상 (드라크마) <input id="mission-reward" type="number" min="1" max="5" class="num" data-change="missionSetting" data-key="reward" value="${s.settings.mission.reward}"></label>
    </div>
    <h3>상품 풀</h3>
    <p class="muted">시트에서 표를 복사해 그대로 붙여 넣으세요. 첫 줄은 '순위'와 상품 이름, 다음 줄부터 순위마다 O(받음)·-(안 받음). 시상대, 상품 공개, 종료 대본에 쓰입니다. 비우면 기본 표로 돌아갑니다.</p>
    <textarea id="prize-table" rows="6" data-change="prizeTable" class="prize-table">${esc(s.settings.prizeTable)}</textarea>
    ${prizeSummary(s)}
    <h3>진행자 대본</h3>
    <p class="muted">진행 탭 맨 위에 장면마다 보이는 멘트입니다. 고친 뒤 칸을 벗어나면 저장되고, 비우면 기본 대본으로 돌아갑니다. 줄 앞에 !를 붙이면 박수·함성 유도 줄(금색 ▶)로 보입니다.</p>
    <details class="script-edit"><summary>장면별 대본 고치기 (${Object.keys(s.scripts ?? {}).length}개 수정됨)</summary>
      ${SCRIPT_SCENES.map(
        (x) => `<label>${esc(x.label)}${s.scripts?.[x.key] ? ' <span class="gold">수정됨</span>' : ''}
        <textarea id="script-${x.key}" rows="2" data-change="script" data-key="${x.key}">${esc(s.scripts?.[x.key] ?? x.text)}</textarea></label>`,
      ).join('')}
    </details>
    <h3>진행 모드</h3>
    ${
      isReal(localStorage)
        ? `<p class="muted">지금은 <strong>실제 모드</strong>입니다. 모든 조작이 실제 칸에 자동 저장되고, 결과 확정마다 백업 파일을 자동으로 내려받습니다.</p>
    <div class="row"><button data-act="toTest">테스트 모드로</button><span class="muted">실제 기록은 그대로 보관</span></div>`
        : `<p class="muted">지금은 <strong>테스트 모드</strong>입니다. 테스트 칸에 따로 저장되고 백업 파일은 자동으로 받지 않습니다. 행사 시작 전에 아래 버튼을 누르세요.</p>
    <div class="row"><button data-act="startReal" class="on">실제 진행 시작</button><span class="muted">팀·문제·설정·지급표·대본을 가져가고 금화·로그는 처음부터</span></div>`
    }
    <h3>초기화</h3>
    <p class="muted">실제 모드에서는 누르면 지금 상태를 백업 파일로 먼저 내려받습니다. 지금 모드의 칸만 지웁니다.</p>
    <div class="row">
      <button data-act="resetProgress" class="danger">진행 초기화</button>
      <span class="muted">금화·이벤트·결과·로그만 지움. 팀 이름·인원, 문제, 설정, 지급표, 대본은 유지</span>
    </div>
    <div class="row">
      <button data-act="resetAll" class="danger">완전 초기화</button>
      <span class="muted">처음 실행한 상태로. 문제는 data/questions.json에서 다시 불러옴</span>
    </div>
  </section>`;
}

/** 정박 단계: 최종 순위 (타이브레이커 근거 포함) */
export function arrivalPanel(s: AppState): string {
  const rows = standings(s)
    .map(
      (r) => `<tr><td class="num">${r.rank}</td><td>${esc(teamName(s, r.id))}</td><td class="num gold">${r.coins}</td>
        <td class="num">${r.oxSurvivors}</td><td class="num">${r.charades}</td></tr>`,
    )
    .join('');
  return `<div class="game">
    <div class="row"><h3>최종 순위</h3><button data-act="replayArrival">입항 연출 다시 시작</button></div>
    <table class="grid"><thead><tr><th>순위</th><th>팀</th><th>금화</th><th>OX 생존</th><th>몸으로 맞힘</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted">금화가 같으면 OX 생존자 수, 그다음 몸으로 말해요 맞힌 수로 정합니다.</p></div>${s.phase === 'arrival' ? prizePanel(s) : ''}`;
}

/** 상품 공개 진행 (D70): 공개 순서(꼴찌부터)와 지금 어디까지 왔는지, 다음 Space가 할 일. 공동 순위는 수량 경고 */
function prizePanel(s: AppState): string {
  const t = parsePrizeTable(s.settings.prizeTable);
  const order = prizeOrder(s);
  const shown = s.live.prizeReveal?.shown ?? -1;
  const items = order
    .map((g, i) => {
      const names = g.teamIds.map((id) => esc(teamName(s, id))).join(', ');
      const prize = specialItems(t, g.rank).join('·') || '특별 상품 없음';
      const tie = g.teamIds.length > 1 ? ` <span class="danger-text">공동 ${g.teamIds.length}팀: ${esc(prize)} ${g.teamIds.length}개 필요</span>` : '';
      return `<li class="${i < shown ? 'muted' : i === shown ? 'gold' : ''}">${g.rank}위 ${names} → ${esc(prize)}${tie}</li>`;
    })
    .join('');
  const hint =
    shown < 0 ? 'Space: 상품 공개 시작 (스크린에 카드판)' : shown < order.length ? `Space: ${order[shown].rank}위 공개 (두구두구)` : shown === order.length ? 'Space: 모든 배 공통 상품' : 'Space: 종료 단계로';
  return `<div class="game"><h3>상품 공개</h3><p><kbd>Space</kbd> ${hint}</p><ol class="prize-order">${items}</ol></div>`;
}

export function emergencyPanel(s: AppState, ui: HostUi, canUndo: boolean): string {
  if (!ui.emergency) return `<aside class="emergency closed"><button data-act="emergency">비상 <kbd>Esc</kbd></button></aside>`;
  return `
  <aside class="emergency">
    <div class="row"><strong class="danger-text">비상 패널</strong><button data-act="emergency">닫기 <kbd>Esc</kbd></button></div>
    <p class="muted">스크린에는 보이지 않습니다</p>
    <label>단계 바로 이동
      <select data-change="jump">${PHASES.map((p) => `<option value="${p}" ${p === s.phase ? 'selected' : ''}>${PHASE_LABEL[p]}</option>`).join('')}</select>
    </label>
    <button data-act="undo" ${canUndo ? '' : 'disabled'}>마지막 조작 되돌리기</button>
    <button data-act="export">백업 내보내기</button>
    <button data-act="tab" data-tab="teams">금화 직접 수정 (팀 관리)</button>
    <button data-act="skipEvents">남은 이벤트 모두 건너뛰기</button>
  </aside>`;
}

export function footer(s: AppState, canUndo: boolean): string {
  const last = s.log.slice(-5).reverse();
  return `
  <footer class="logbar">
    <ol>${last.map((l) => `<li><span class="muted">${l.time}</span> ${esc(l.text)}</li>`).join('') || '<li class="muted">기록 없음</li>'}</ol>
    <button data-act="undo" ${canUndo ? '' : 'disabled'}>되돌리기 <kbd>Ctrl+Z</kbd></button>
  </footer>`;
}

const QUESTION_FORMS: { kind: QuestionKind; label: string; hint: string }[] = [
  { kind: 'zoom', label: '확대 사진 퀴즈', hint: '이미지 경로 | 정답 | 어려움 x,y,배율 | 보통 | 쉬움 (위치는 선택, 비우면 자동) — 예: assets/zoom/01.jpg | GitHub | 0.3,0.6,6 | 0.3,0.6,3' },
  { kind: 'song', label: '노래 1초 퀴즈', hint: '음원 경로 | 시작초 | 하이라이트초 | 곡명 | 정답 이미지(선택) — 예: assets/song/01.mp3 | 42 | 60 | 곡명 | assets/song/01.jpg' },
  { kind: 'charades', label: '몸으로 말해요 제시어', hint: '분야 | 제시어 (한 줄에 하나, 분야를 비우면 기타)' },
  { kind: 'ox', label: 'OX 문제', hint: 'O 또는 X | 문제 | 해설 (선택)' },
  { kind: 'oxRevival', label: 'OX 패자부활 문제', hint: '첫 번째 문제를 씁니다. 형식은 OX 문제와 같음' },
];

/**
 * 확대 위치 고르기 (D27): 왼쪽 원본을 클릭해 중심을, 슬라이더로 배율을 정하고 오른쪽에서 스크린 화면을 미리 본다.
 * 사각형·미리보기의 위치는 진행자 창의 paintPick()이 ui.pick 값으로 칠한다 (슬라이더를 끄는 중에 화면을 다시 그리지 않도록)
 */
function zoomPicker(s: AppState, pick: HostUi['pick']): string {
  const list = s.questions.zoom;
  if (!list.length) return '';
  const q = pick && list[pick.index];
  const btns = list
    .map((z, i) => `<button data-act="pickZoom" data-index="${i}" class="${pick?.index === i ? 'primary' : ''}">${i + 1}${z.focus ? '' : ' (중앙)'}</button>`)
    .join('');
  // 고르는 문제의 단계 버튼. 직접 정하지 않은 보통·쉬움은 (자동)
  const own = q ? [q.focus, q.focus2, q.focus3] : [];
  const stageBtns = q
    ? ZOOM_STAGE_NAMES.map((name, st) => `<button data-act="pickZoom" data-index="${pick.index}" data-stage="${st}" class="${pick.stage === st ? 'primary' : ''}">${name} ${ZOOM_POINTS[st]}점${st > 0 && !own[st] ? ' (자동)' : ''}</button>`).join('')
    : '';
  return `
    <div class="zp">
      <div class="row"><strong>확대 위치 고르기</strong>${btns}</div>
      ${q ? `<div class="row"><span class="muted">${pick.index + 1}번 단계:</span>${stageBtns}</div>` : ''}
      ${
        q
          ? `<div class="zp-body">
        <figure><figcaption class="muted">원본: 클릭해서 확대 중심 고르기</figcaption>
          <div class="zp-frame zp-src" data-act="pickPoint"><img src="${esc(q.image)}" alt=""><span class="zp-box"></span></div></figure>
        <figure><figcaption class="muted">스크린에 보일 화면</figcaption>
          <div class="zp-frame"><img class="zp-zoom" src="${esc(q.image)}" alt=""></div></figure>
      </div>
      <div class="row">
        <label>배율 <input type="range" id="zp-scale" min="1" max="10" step="0.5" value="${pick.focus.scale}" data-input="pickScale"></label>
        <span class="zp-val"></span>
        <button data-act="applyZoom" class="primary">이 위치로 저장</button>
        <button data-act="resetZoom">${pick.stage === 0 ? '중앙 4배로' : '자동 값으로'}</button>
      </div>`
          : '<p class="muted">문제 번호를 누르면 사진이 열립니다. (중앙)은 아직 위치를 정하지 않은 문제입니다. 단계마다 보여 줄 부분을 따로 고를 수 있고, 안 고른 보통·쉬움은 어려움 위치에서 배율만 줄여 자동으로 보여 줍니다.</p>'
      }
    </div>`;
}

export function questionsPanel(s: AppState, ui: HostUi): string {
  const drafts = ui.drafts;
  const forms = QUESTION_FORMS.map(({ kind, label, hint }) => {
    const text = drafts[kind] ?? formatQuestions(kind, s.questions[kind]);
    const dirty = drafts[kind] !== undefined;
    return `
    <div class="qform">
      <div class="row"><strong>${label}</strong><span class="muted">${(s.questions[kind] as unknown[]).length}개 저장됨</span>
        <button data-act="saveQuestions" data-kind="${kind}" data-label="${label}" class="${dirty ? 'primary' : ''}">저장</button></div>
      <p class="muted">${esc(hint)}</p>
      <textarea id="q-${kind}" data-input="draft" data-kind="${kind}" rows="${kind === 'charades' ? 8 : 6}" spellcheck="false">${esc(text)}</textarea>
    </div>${kind === 'zoom' ? zoomPicker(s, ui.pick) : ''}`;
  }).join('');
  return `
  <section>
    <p class="muted">이미지·음원 파일은 public/assets/zoom, public/assets/song 폴더에 넣고 경로를 적습니다. 순서는 줄 순서대로입니다.</p>
    ${forms}
    <div class="row">
      <button data-act="exportQuestions" class="primary">문제 파일 내보내기 (questions.json)</button>
      <button data-act="defaultQuestions">기본 문제 파일 다시 불러오기</button>
    </div>
    <p class="muted">내보낸 파일로 public/data/questions.json을 덮어쓰고 npm run build를 하면 검토한 문제가 기본 문제로 고정됩니다.</p>
  </section>`;
}

/** 행사 전 점검 (설정 단계 진행 탭): 문제 사진·노래·BGM 파일과 스크린 창 연결 */
export function checkPanel(c: HostUi['check']): string {
  const result = !c || c.running
    ? ''
    : `<ul class="check-list">
        <li class="${c.missing.length ? 'danger-text' : 'ok'}">파일 ${c.total}개 중 ${c.missing.length ? `없는 파일 ${c.missing.length}개` : '모두 있음'}</li>
        ${c.missing.map((p) => `<li class="danger-text">없음: ${esc(p)}</li>`).join('')}
        <li class="${c.screen ? 'ok' : 'danger-text'}">스크린 창: ${c.screen ? '연결됨' : '응답 없음 (빔프로젝터 창에 ?view=screen 주소를 열어 두세요)'}</li>
      </ul>${c.missing.length ? '<p class="muted">파일을 public/assets에 넣고 다시 빌드하거나, 문제 편집 탭에서 경로를 고치세요. 문제 파일을 고쳤다면 "기본 문제 파일 다시 불러오기"를 누르세요.</p>' : ''}`;
  return `<div class="game"><h3>행사 전 점검</h3>
    <div class="row"><button data-act="check" class="primary" ${c?.running ? 'disabled' : ''}>${c?.running ? '점검 중…' : '점검하기'}</button>
      <span class="muted">문제 사진·노래·BGM 파일이 있는지, 스크린 창이 연결됐는지 확인합니다</span></div>${result}</div>`;
}

/** 설정 탭 상품 풀 미리보기: 순위별 특별 상품(같은 상품 순위끼리 묶음)과 모든 배가 받는 공통 상품 */
function prizeSummary(s: AppState): string {
  const t = parsePrizeTable(s.settings.prizeTable);
  const lines: string[] = [];
  t.ranks.forEach((_, i) => {
    const items = specialItems(t, i + 1).join('·') || '특별 상품 없음';
    const last = lines.at(-1);
    if (last && last.endsWith(`: ${items}`)) lines[lines.length - 1] = last.replace(/^(\d+)(~\d+)?등/, `$1~${i + 1}등`);
    else lines.push(`${i + 1}등: ${items}`);
  });
  const common = commonItems(t);
  return `<ul class="muted prize-summary">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}${common.length ? `<li>모든 배: ${esc(common.join('·'))}</li>` : ''}</ul>`;
}
