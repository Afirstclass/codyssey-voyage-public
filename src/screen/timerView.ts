// 타이머 표시 (두 창 공용). 남은 시간은 HTML 속성의 종료 시각으로 매 틱 계산한다
import { remainingMs, type Timer } from '../state/timer';

const fmt = (ms: number) => {
  const sec = Math.ceil(ms / 1000);
  return sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : String(sec);
};

const attrs = (t: Timer) => `data-ends="${t.endsAt ?? ''}" data-left="${t.leftMs}" data-dur="${t.durationMs}"`;

/** 숫자 타이머 */
export function timerHtml(t: Timer | null, cls = ''): string {
  if (!t) return '';
  return `<span class="timer ${cls}" ${attrs(t)}>${fmt(remainingMs(t, Date.now()))}</span>`;
}

const R = 45;
const C = 2 * Math.PI * R;

/** 원형 타이머 (숫자 + 줄어드는 원) */
export function ringHtml(t: Timer | null, cls = ''): string {
  if (!t) return '';
  return `<div class="ring ${cls}" ${attrs(t)}>
    <svg viewBox="0 0 100 100"><circle class="ring-bg" cx="50" cy="50" r="${R}"/><circle class="ring-fg" cx="50" cy="50" r="${R}" stroke-dasharray="${C}"/></svg>
    <span class="timer-num"></span>
  </div>`;
}

/** 화면의 모든 타이머 갱신. 0이 되면 ended 클래스 */
export function tickTimers(root: ParentNode): void {
  const now = Date.now();
  root.querySelectorAll<HTMLElement>('[data-dur]').forEach((el) => {
    const t: Timer = { durationMs: Number(el.dataset.dur), endsAt: el.dataset.ends ? Number(el.dataset.ends) : null, leftMs: Number(el.dataset.left) };
    const left = remainingMs(t, now);
    el.classList.toggle('ended', left === 0);
    el.classList.toggle('paused', t.endsAt === null && left > 0);
    // 마지막 5초: 게임 화면 타이머가 커지며 붉어진다 (CSS는 .game-screen 안에서만)
    el.classList.toggle('urgent', t.endsAt !== null && left > 0 && left <= 5000);
    if (el.classList.contains('ring')) {
      el.querySelector('.timer-num')!.textContent = fmt(left);
      (el.querySelector('.ring-fg') as SVGCircleElement).style.strokeDashoffset = String(C * (1 - left / t.durationMs));
    } else {
      el.textContent = fmt(left);
    }
  });
}
