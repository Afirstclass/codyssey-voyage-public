// 출항 장면 (D44): 출항 단계에 들어가면 6초 동안 새벽 바다, 뱃머리에 선 사람이 소라고동을 불고
// 소리 파동이 퍼지며 화면이 떨린 뒤 "닻을 올려라!", 수평선의 함대가 돛을 펴고 떠난다. 그림은 SVG 실루엣
import { wavesHtml } from './openingScene';

export const DEPART_MS = 6000;

/** 수평선을 지나가는 작은 배 실루엣 (원점이 배 바닥 가운데) */
const smallShip = (x: number, k: number, d: number) => `<g transform="translate(${x} 588) scale(${k})"><g class="dp-ship" style="--d:${d}s">
  <path d="M-40 0 Q0 14 40 0 L32 10 Q0 20 -32 10Z"/><path d="M-2 0 V-70 M-2 -64 Q-30 -40 -32 -6 H-2Z M2 -60 Q26 -40 28 -10 H2Z"/>
</g></g>`;

export function departureHtml(): string {
  return `<div class="departure">
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="dawn" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#1b2a55"/><stop offset="0.45" stop-color="#7b5a8a"/><stop offset="0.62" stop-color="#f0a46a"/><stop offset="0.66" stop-color="#2a4a78"/><stop offset="1" stop-color="#0b1c38"/>
        </linearGradient>
        <radialGradient id="sun"><stop offset="0" stop-color="#ffe7a8"/><stop offset="1" stop-color="#ffb36b" stop-opacity="0"/></radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#dawn)"/>
      <circle cx="1120" cy="590" r="170" fill="url(#sun)"/>
      <circle cx="1120" cy="594" r="48" fill="#ffe2a0"/>
      <rect y="594" width="1600" height="306" fill="#14305a" opacity=".85"/>
      <g class="dp-fleet">${smallShip(900, 0.6, 0)}${smallShip(1010, 0.45, 0.25)}${smallShip(1260, 0.55, 0.1)}${smallShip(1380, 0.4, 0.35)}</g>
      <g class="dp-shake">
        <g class="dp-rings">${[0, 0.45, 0.9].map((d) => `<circle cx="672" cy="404" r="60" style="--d:${d}s"/>`).join('')}</g>
        <g class="dp-sil">
          <path d="M290 640 V170 M292 200 Q440 320 292 560Z M286 210 Q170 330 286 520Z" class="dp-mast"/>
          <path d="M0 900 V650 L520 612 Q640 600 712 548 L736 566 Q700 650 610 712 L560 900Z"/>
          <path d="M0 640 L520 600 Q630 590 700 546" class="dp-rail"/>
          <path d="M540 606 L556 520 L566 520 L572 606 L584 606 L578 512 L552 512 L528 606Z"/>
          <path d="M550 520 L546 452 Q562 436 580 450 L578 520Z"/>
          <path d="M552 456 Q514 486 500 556 Q526 530 548 522Z"/>
          <circle cx="566" cy="424" r="19"/>
          <path d="M578 456 L612 438 L606 426 L572 442Z"/>
          <path d="M600 420 Q646 392 674 426 Q652 448 606 440Z"/>
          <path d="M552 470 L534 500 L542 504 L558 478Z"/>
        </g>
      </g>
    </svg>
    ${wavesHtml()}
    <p class="dp-cry">닻을 올려라!</p>
  </div>`;
}
