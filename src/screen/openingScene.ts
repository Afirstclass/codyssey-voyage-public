// 대기 화면과 오프닝 3컷 (D35). 문구는 초안이며 사용자 검토 후 고친다
import { activeTeams } from '../state/actions';
import type { AppState } from '../state/types';
import { TOTAL_COINS } from '../engine/ledger';
import { esc } from '../host/panels';
import { mapHtml } from './voyageMap';
import { ringHtml } from './timerView';

/** 움직이는 파도 띠 (대기 화면·출항 장면 바닥). 같은 물결을 두 번 이어 그려 옆으로 흘려도 끊기지 않게 한다 */
export function wavesHtml(): string {
  const wave = (h: number) => `M0 ${h} ${Array(8).fill(`q50 -${h / 3} 100 0 t100 0`).join(' ')} V200 H0Z`;
  return `<div class="waves">${[60, 90, 120]
    .map((h, i) => `<svg class="wave w${i}" viewBox="0 0 1600 200" preserveAspectRatio="none" aria-hidden="true"><path d="${wave(h)}"/></svg>`)
    .join('')}</div>`;
}

/** 설정 단계 대기 화면 (D43): 푸른 바다 위 타이틀과 "곧 출항합니다"만. 섬·게임·팀이 미리 드러나지 않게 한다 */
export function lobbyView(): string {
  return `<div class="lobby">
    <div class="lobby-title">
      <p class="kicker">CODYSSEY</p>
      <h1>귀향의 항해</h1>
      <p class="lobby-sub">곧 출항합니다</p>
    </div>
    ${wavesHtml()}
  </div>`;
}

/** 오프닝 컷 c (0 승선 명단, 1 세계관, 2 항해 규칙, 3 항로) */
export function openingHtml(c: number, s: AppState): string {
  if (c === 0) {
    // 승선 명단 (D43): 팀 색과 이름만. 인원은 보이지 않는다.
    // 팀 이름 정하기 (D51): 안내 + 타이머. 이름·타이머는 screen.ts가 컷을 다시 그리지 않고 제자리에서 바꾼다
    const crew = activeTeams(s)
      .map((t, i) => `<li data-team="${t.id}" style="--d:${0.3 + i * 0.12}s"><span class="swatch" style="background:${t.color}"></span><span class="crew-name">${esc(t.name)}</span></li>`)
      .join('');
    return `<div class="opening op-rules">
      <div class="scroll op-scroll op-crew mood-neutral" style="--ev:#6b4224">
        <h2>승선 명단</h2>
        <p class="crew-ask">배의 이름을 지어 주세요</p>
        <div class="crew-timer">${ringHtml(s.live.eventTimer)}</div>
        <ul class="${activeTeams(s).length > 10 ? 'dense' : ''}">${crew}</ul>
      </div>
    </div>`;
  }
  if (c === 1) {
    const lines = [
      '트로이 전쟁이 끝났다.',
      `${activeTeams(s).length}척의 배가 고향 이타카로 돌아간다.`,
      '그러나 바다의 신들은 쉽게 길을 내주지 않는다.',
    ];
    return `<div class="opening op-night">
      <div class="stars"></div>
      <div class="op-center">
        <p class="kicker">CODYSSEY</p>
        <h1>귀향의 항해</h1>
        ${lines.map((l) => `<p class="narr" data-text="${l}"></p>`).join('')}
      </div>
    </div>`;
  }
  if (c === 2) {
    const rules = [
      '섬마다 시련이 기다린다. 순위가 높을수록 드라크마(금화)를 더 받는다.',
      '항해의 시작과 끝마다 운명의 조타륜이 돈다.',
      `이 바다의 드라크마는 모두 ${TOTAL_COINS}개. 누군가 얻으면 누군가는 잃는다.`,
      '드라크마를 가장 많이 모은 배가 가장 먼저 이타카에 닿는다.',
    ];
    return `<div class="opening op-rules">
      <div class="scroll op-scroll mood-neutral" style="--ev:#6b4224">
        <h2>항해 규칙</h2>
        <ol>${rules.map((r, i) => `<li style="--d:${0.6 + i * 1.6}s">${r}</li>`).join('')}</ol>
      </div>
    </div>`;
  }
  return `<div class="opening op-route">
    ${mapHtml(null)}
  </div>`;
}
