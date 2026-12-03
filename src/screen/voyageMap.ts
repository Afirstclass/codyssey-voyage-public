// 양피지 고지도 (D34, D38): 항해 1~4·귀향에 들어갈 때 함대가 점선 항로를 따라 다음 섬으로 간다. 그림 파일 없이 SVG로 그린다.
// 낡은 종이(얼룩·탄 가장자리·접힌 자국) 위에 섬마다 신화 속 괴물·인물 삽화와 시련(게임) 이름을 적는다.
// public/assets/art/map.jpg가 있으면 종이 바탕만 그 그림으로 바뀐다(섬·삽화·항로·배는 그대로 위에 그린다)
import type { PhaseId } from '../state/types';
import { VOYAGE_INFO } from '../state/phases';
import { charybdis, CIRCE, CYCLOPS, PALACE, SCYLLA, SERPENT, SIREN, TRIDENT, TROJAN_HORSE } from './mapArt';

/** 지도 연출 시간. 이어서 구간 명화 컷신이 나온다 */
export const MAP_MS = 4500;
/** 함대가 움직이는 구간 (지도가 뜬 뒤 SAIL_AT부터 SAIL_MS 동안) */
const SAIL_AT = 800;
const SAIL_MS = 2800;

/**
 * 항로 순서대로의 섬. 위치는 신화 속 장소라 실제 지형이 아닌 그림 지도 좌표(1600×900).
 * sub: 섬 이름 아래 작은 글씨(시련 이름), art: 삽화와 그 위치 [그림, 섬 중심 기준 dx, dy, 배율]
 */
export const ISLANDS = [
  { name: '트로이', sub: '출항', x: 1400, y: 250, r: 95, seed: 1, art: [TROJAN_HORSE, 0, 30, 1] },
  { name: '키클롭스 섬', sub: VOYAGE_INFO.voyage1.game, x: 1090, y: 610, r: 70, seed: 2.3, art: [CYCLOPS, 0, 10, 0.95] },
  { name: '키르케 섬', sub: VOYAGE_INFO.voyage2.game, x: 650, y: 700, r: 60, seed: 3.7, art: [CIRCE, -20, 18, 0.85] },
  { name: '세이렌 바위', sub: VOYAGE_INFO.voyage3.game, x: 300, y: 470, r: 48, seed: 5.1, art: [SIREN, 0, 12, 0.95] },
  { name: '스킬라·카리브디스', sub: VOYAGE_INFO.voyage4.game, x: 560, y: 200, r: 55, seed: 6.4, art: [SCYLLA, -10, 14, 0.85] },
  { name: '이타카', sub: '귀향', x: 930, y: 340, r: 68, seed: 7.9, art: [PALACE, 0, 16, 0.75] },
] as const;

/** 빈 바다의 장식: 바다뱀, 포세이돈의 삼지창, 카리브디스 소용돌이 [그림, x, y, 배율] */
const SEA_ART = [
  [SERPENT, 1400, 560, 0.85],
  [TRIDENT, 1180, 150, 0.7],
  [charybdis(), 740, 120, 0.45],
] as const;
/** 바다 곳곳의 잔물결 표시 위치 */
const WAVELETS = [
  [260, 130], [380, 300], [120, 320], [760, 460], [820, 560], [460, 560], [980, 800], [1300, 420],
  [1500, 760], [1250, 690], [700, 340], [430, 760], [1520, 120], [1180, 260], [880, 200], [160, 600],
] as const;

/** 단계 → 지도에서 움직일 구간 [출발 섬, 도착 섬]. 지도가 없는 단계는 null */
export function mapLeg(p: PhaseId): [number, number] | null {
  const legs: Partial<Record<PhaseId, [number, number]>> = { voyage1: [0, 1], voyage2: [1, 2], voyage3: [2, 3], voyage4: [3, 4], arrival: [4, 5] };
  return legs[p] ?? null;
}

const f = (n: number) => n.toFixed(1);

/** 해안선 반지름: 사인파를 겹쳐 들쭉날쭉하게. 같은 seed면 늘 같은 모양 */
const coastR = (r: number, a: number, seed: number) =>
  r * (1 + 0.2 * Math.sin(3 * a + seed) + 0.1 * Math.sin(5 * a + seed * 2) + 0.05 * Math.sin(11 * a + seed * 3));

/** 들쭉날쭉한 섬 해안선 (닫힌 곡선) */
function coast(x: number, y: number, r: number, seed: number): string {
  const n = 30;
  const pts = Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    const rr = coastR(r, a, seed);
    return [x + rr * Math.cos(a), y + rr * 0.7 * Math.sin(a)];
  });
  // 점 사이 중점을 지나고 점을 조절점으로 쓰는 부드러운 곡선
  const mid = (i: number) => {
    const [a, b] = [pts[i % n], pts[(i + 1) % n]];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  let d = `M${f(mid(0)[0])} ${f(mid(0)[1])}`;
  for (let i = 1; i <= n; i++) d += ` Q${f(pts[i % n][0])} ${f(pts[i % n][1])} ${f(mid(i)[0])} ${f(mid(i)[1])}`;
  return d + 'Z';
}

/** 섬 둘레 해안 빗금: 해안선 바깥으로 짧은 선을 촘촘히 긋는 동판화식 표현 */
function coastHatch(x: number, y: number, r: number, seed: number): string {
  const n = 54;
  let d = '';
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const rr = coastR(r, a, seed) * 1.04;
    const [c, s] = [Math.cos(a), Math.sin(a) * 0.7];
    const len = 10 + (k % 3) * 5;
    d += `M${f(x + rr * c)} ${f(y + rr * s)} l${f(c * len)} ${f(s * len)}`;
  }
  return `<path class="coast-hatch" d="${d}"/>`;
}

/** 섬 위의 산맥: 작은 봉우리 몇 개와 오른쪽 비탈 빗금 */
function hills(x: number, y: number, r: number, seed: number): string {
  const n = Math.max(2, Math.round(r / 28));
  return Array.from({ length: n }, (_, k) => {
    const hx = x + (k - (n - 1) / 2) * r * 0.42 + Math.sin(seed * 7 + k) * 8;
    const hy = y + Math.cos(seed * 5 + k * 2) * 6;
    const w = 15 + (k % 2) * 6;
    const h = 20 + ((k + 1) % 2) * 8;
    return `<path class="hill" d="M${f(hx - w)} ${f(hy)} L${f(hx)} ${f(hy - h)} L${f(hx + w)} ${f(hy)}"/>
      <path class="hatch-lines" d="M${f(hx + 3)} ${f(hy - h + 6)} l${f(w * 0.5)} ${f(h * 0.5)} M${f(hx + 2)} ${f(hy - h + 14)} l${f(w * 0.4)} ${f(h * 0.4)}"/>`;
  }).join('');
}

/** 섬 i → i+1 항로: 두 섬 사이를 살짝 휘어 가는 곡선. 섬 가장자리에서 출발·도착 */
function legPath(i: number): string {
  const a = ISLANDS[i];
  const b = ISLANDS[i + 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const [ux, uy] = [dx / len, dy / len];
  const s = [a.x + ux * a.r * 0.9, a.y + uy * a.r * 0.6];
  const e = [b.x - ux * b.r * 0.9, b.y - uy * b.r * 0.6];
  const bend = (i % 2 ? 1 : -1) * len * 0.22;
  const c = [(s[0] + e[0]) / 2 - uy * bend, (s[1] + e[1]) / 2 + ux * bend];
  return `M${f(s[0])} ${f(s[1])} Q${f(c[0])} ${f(c[1])} ${f(e[0])} ${f(e[1])}`;
}

/** 잉크로 그린 작은 범선 (원점이 배 바닥 가운데) */
const SHIP = `<g class="ship" transform="translate(-34 -62)">
  <path d="M4 44 Q34 60 64 44 L58 54 Q34 64 10 54Z" fill="#5a3518" stroke="#2b1a0c" stroke-width="2"/>
  <path d="M33 4 V46 M33 8 Q14 20 12 40 H33 M36 12 Q52 22 54 38 H36" fill="#f3e3bd" stroke="#2b1a0c" stroke-width="2" stroke-linejoin="round"/>
  <path d="M33 4 l12 4 -12 4" fill="#a3281e" stroke="#2b1a0c" stroke-width="1.5"/>
</g>`;

/** 나침반 장미 (북쪽 N) */
const COMPASS = `<g class="compass" transform="translate(170 770)">
  ${Array.from({ length: 16 }, (_, k) => `<line x1="0" y1="0" x2="${f(1900 * Math.sin((k * Math.PI) / 8))}" y2="${f(-1900 * Math.cos((k * Math.PI) / 8))}" class="rhumb"/>`).join('')}
  <circle r="74" fill="none" stroke="#3b2a1a" stroke-width="2"/><circle r="66" fill="none" stroke="#3b2a1a" stroke-width="1"/>
  ${[0, 90, 180, 270].map((a) => `<path d="M0 -70 L12 -12 L0 0 Z" fill="#3b2a1a" transform="rotate(${a})"/><path d="M0 -70 L-12 -12 L0 0 Z" fill="#c9a86a" transform="rotate(${a})"/>`).join('')}
  ${[45, 135, 225, 315].map((a) => `<path d="M0 -44 L7 -7 L0 0 L-7 -7Z" fill="#8a2a1e" transform="rotate(${a})"/>`).join('')}
  <circle r="6" fill="#c9a86a" stroke="#3b2a1a" stroke-width="2"/>
  <text y="-86" class="cn">N</text>
</g>`;

/** 그림 문자열을 (x, y)에 배율 k로 놓는다 */
const place = (art: string, x: number, y: number, k: number) => `<g transform="translate(${x} ${y}) scale(${k})"><g filter="url(#rough)">${art}</g></g>`;

/** 종이 질감 필터·그라데이션·빗금 무늬 */
const DEFS = `<defs>
  <radialGradient id="paper" cx="48%" cy="46%" r="78%"><stop offset="0.3" stop-color="#ead3a0"/><stop offset="0.75" stop-color="#d2ae72"/><stop offset="1" stop-color="#7a5225"/></radialGradient>
  <filter id="grain" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.6 0 0 0 -0.6"/><feComposite operator="in" in2="SourceGraphic"/></filter>
  <filter id="stain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.009" numOctaves="4" seed="11"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  4 0 0 0 -2.15"/><feComposite operator="in" in2="SourceGraphic"/></filter>
  <filter id="burn" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="4" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="70"/><feGaussianBlur stdDeviation="6"/></filter>
  <filter id="rough"><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3"/></filter>
  <linearGradient id="foldV" x1="0" x2="1"><stop offset="0" stop-color="#5a3a18" stop-opacity="0"/><stop offset="0.48" stop-color="#5a3a18" stop-opacity=".28"/><stop offset="0.52" stop-color="#fff3d0" stop-opacity=".35"/><stop offset="1" stop-color="#fff3d0" stop-opacity="0"/></linearGradient>
  <linearGradient id="foldH" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5a3a18" stop-opacity="0"/><stop offset="0.48" stop-color="#5a3a18" stop-opacity=".24"/><stop offset="0.52" stop-color="#fff3d0" stop-opacity=".3"/><stop offset="1" stop-color="#fff3d0" stop-opacity="0"/></linearGradient>
  <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="7" stroke="#3b2a1a" stroke-width="1.4"/></pattern>
</defs>`;

/** map.jpg가 실제로 있을 때만 바탕으로 쓴다 (없는 파일을 넣으면 미리보기 서버가 HTML을 돌려줘 화면이 깨진다) */
let mapBg = false;
if (typeof Image !== 'undefined') {
  const probe = new Image();
  probe.onload = () => (mapBg = true);
  probe.src = 'assets/art/map.jpg';
}

/** 낡은 종이 바탕: 색 → (있으면) map.jpg → 얼룩 → 결 → 접힌 자국 → 테두리 */
const paper = () => `<rect width="1600" height="900" fill="url(#paper)"/>
  ${mapBg ? '<image href="assets/art/map.jpg" width="1600" height="900" preserveAspectRatio="xMidYMid slice"/>' : ''}
  <rect width="1600" height="900" fill="#7a4a1a" opacity=".22" filter="url(#stain)"/>
  <rect width="1600" height="900" fill="#4a2e12" opacity=".35" filter="url(#grain)"/>
  <rect x="520" y="0" width="26" height="900" fill="url(#foldV)"/><rect x="1054" y="0" width="26" height="900" fill="url(#foldV)"/>
  <rect x="0" y="437" width="1600" height="26" fill="url(#foldH)"/>
  <g class="frame"><rect x="34" y="30" width="1532" height="840"/><rect x="48" y="44" width="1504" height="812" class="scale"/><rect x="58" y="54" width="1484" height="792"/></g>`;

/** 타 들어간 가장자리 (구멍 뚫린 사각형을 울퉁불퉁하게 일그러뜨린다) */
const BURN = `<path d="M-60 -60 H1660 V960 H-60Z M10 10 V890 H1590 V10Z" fill="#2a1606" fill-rule="evenodd" filter="url(#burn)"/>`;

/**
 * 지도 SVG. leg가 있으면 그 구간을 붉은 잉크로 그려 나가며 함대가 이동하고(playMap이 움직임),
 * 지나온 구간은 붉은 실선, 남은 구간은 점선. leg가 null이면 전체 항로를 점선으로 보여 준다(오프닝)
 */
export function mapHtml(leg: [number, number] | null): string {
  const [from, to] = leg ?? [0, 0];
  const routes = ISLANDS.slice(0, -1)
    .map((_, i) => {
      const d = legPath(i);
      // 이번 구간은 점선 위에 붉은 잉크 선을 겹쳐 그려 나간다
      if (leg && i === from) return `<path d="${d}" class="route todo"/><path d="${d}" class="route leg"/>`;
      return `<path d="${d}" class="route ${leg && i < from ? 'done' : 'todo'}"/>`;
    })
    .join('');
  const islands = ISLANDS.map((s, i) => {
    const d = coast(s.x, s.y, s.r, s.seed);
    const state = leg && i === to ? 'dest' : leg && i <= from ? 'visited' : '';
    const [art, dx, dy, k] = s.art;
    const ly = s.y + s.r * 0.7 + 52;
    // 물결선 두 겹 + 해안 빗금 + 땅(빗금 그림자) + 산맥 + 삽화 + 이름·시련
    return `<g class="island ${state}">
      <path d="${d}" class="ripple" transform="translate(${s.x} ${s.y}) scale(1.3) translate(${-s.x} ${-s.y})"/>
      <path d="${d}" class="ripple" transform="translate(${s.x} ${s.y}) scale(1.16) translate(${-s.x} ${-s.y})"/>
      ${coastHatch(s.x, s.y, s.r, s.seed)}
      <path d="${d}" class="land"/>
      <clipPath id="clip${i}"><path d="${d}"/></clipPath>
      <path d="${d}" class="land-shade" transform="translate(10 8)" clip-path="url(#clip${i})"/>
      ${hills(s.x, s.y + s.r * 0.35, s.r, s.seed)}
      ${state === 'dest' ? `<circle cx="${s.x}" cy="${s.y}" r="${s.r + 34}" class="dest-ring"/>` : ''}
      ${place(art, s.x + dx, s.y + dy, k)}
      <text x="${s.x}" y="${ly}" class="iname">${s.name}</text>
      <text x="${s.x}" y="${ly + 36}" class="isub">${s.sub}</text>
    </g>`;
  }).join('');
  const sea =
    SEA_ART.map(([art, x, y, k]) => place(art, x, y, k)).join('') +
    `<path class="wavelet" d="${WAVELETS.map(([x, y]) => `M${x} ${y} q9 -7 18 0 q9 7 18 0 M${x + 10} ${y + 12} q9 -7 18 0`).join(' ')}"/>`;
  const start = ISLANDS[from];
  return `<div class="vmap">
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      ${DEFS}
      ${paper()}
      ${COMPASS}
      <g>
        ${sea}
        ${routes}
        ${islands}
        <g class="cartouche" transform="translate(1260 800)">
          <path d="M-190 -40 Q-200 -6 -190 28 L190 28 Q200 -6 190 -40Z M-190 -40 q-26 -6 -24 22 q2 22 24 18 M190 -40 q26 -6 24 22 q-2 22 -24 18"/>
          <text y="6">귀향의 항로</text>
        </g>
      </g>
      ${BURN}
      <g class="fleet" transform="translate(${start.x} ${start.y - 10})">${SHIP}</g>
    </svg>
  </div>`;
}

/** 지도에서 함대를 움직이고, 항로를 붉은 잉크로 그려 나간다. 지도 DOM이 사라지면 저절로 멈춘다 */
export function playMap(root: HTMLElement): void {
  const leg = root.querySelector<SVGPathElement>('.route.leg');
  const fleet = root.querySelector<SVGGElement>('.fleet');
  if (!leg || !fleet) return;
  const total = leg.getTotalLength();
  leg.style.strokeDasharray = `${total}`;
  const start = performance.now();
  const step = () => {
    if (!leg.isConnected) return;
    const p = Math.min(1, Math.max(0, (performance.now() - start - SAIL_AT) / SAIL_MS));
    const k = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2; // 천천히 출발해 천천히 도착
    const at = leg.getPointAtLength(total * k);
    const ahead = leg.getPointAtLength(Math.min(total, total * k + 1));
    // 서쪽(왼쪽)으로 갈 때는 배를 좌우로 뒤집는다. 물결 따라 살짝 흔들린다
    const flip = ahead.x < at.x ? -1 : 1;
    const bob = Math.sin(performance.now() / 260) * 3;
    fleet.setAttribute('transform', `translate(${f(at.x)} ${f(at.y - 10 + bob)}) scale(${flip} 1)`);
    leg.style.strokeDashoffset = `${total * (1 - k)}`;
    if (p < 1 || performance.now() - start < MAP_MS) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
