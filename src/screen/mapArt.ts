// 고지도 삽화 (D38): 섬마다 신화 속 괴물·인물을 잉크 선화로 그린다. 그림 파일 없이 SVG 경로만 쓴다.
// 모든 그림은 원점(0,0)이 그림 바닥 가운데이고, 위쪽이 음수 y. 색은 CSS(.ink, .inkf, .hatch)가 정한다
const f = (n: number) => n.toFixed(1);

/** 트로이 목마: 바퀴 달린 받침 위 나무 말 (왼쪽을 본다) */
export const TROJAN_HORSE = `<g class="art">
  <path class="inkf" d="M-62 -20 H62 V-8 H-62Z"/>
  <path class="ink" d="M-54 -14 H54"/>
  <circle class="inkf" cx="-44" cy="-4" r="10"/><circle class="inkf" cx="0" cy="-4" r="10"/><circle class="inkf" cx="44" cy="-4" r="10"/>
  <path class="ink" d="M-44 -4 l6 -6 M0 -4 l6 -6 M44 -4 l6 -6"/>
  <path class="inkf" d="M-38 -20 L-36 -58 M-24 -20 L-24 -56 M26 -20 L26 -56 M40 -20 L38 -58" style="fill:none;stroke-width:7"/>
  <path class="inkf" d="M-50 -62 Q-52 -92 -14 -92 L36 -92 Q60 -92 60 -68 Q60 -52 38 -52 L-36 -52 Q-50 -52 -50 -62Z"/>
  <path class="ink thin" d="M-46 -80 H56 M-49 -68 H59 M-12 -92 V-52 M22 -92 V-52"/>
  <path class="inkf" d="M-42 -84 L-58 -126 Q-62 -140 -74 -136 L-92 -124 Q-98 -116 -88 -114 L-68 -116 L-30 -86Z"/>
  <path class="ink thin" d="M-52 -112 L-38 -88 M-60 -126 l-3 -12 l8 9"/>
  <circle cx="-72" cy="-126" r="2.6" class="dot"/>
  <path class="ink" d="M-62 -136 Q-50 -120 -42 -100 Q-48 -118 -56 -134"/>
  <path class="ink" d="M60 -76 Q80 -66 72 -40"/>
  <rect class="inkf" x="4" y="-84" width="14" height="22"/>
</g>`;

/** 키클롭스: 바위 뒤에서 일어서는 외눈 거인. 헝클어진 머리·수염, 찌푸린 이마, 송곳니, 어깨에 멘 통나무 몽둥이 */
export const CYCLOPS = `<g class="art">
  <path class="inkf" d="M70 -60 L132 -176 Q140 -190 150 -180 Q156 -168 146 -158 L88 -46Z"/>
  <path class="ink thin" d="M118 -150 l10 4 M108 -128 l10 5 M134 -170 l8 6"/>
  <path class="inkf" d="M-96 0 Q-100 -64 -48 -78 Q0 -88 48 -78 Q100 -64 96 0Z"/>
  <path class="shade" d="M30 -80 Q100 -64 96 0 H40 Q60 -40 30 -80Z"/>
  <path class="ink thin" d="M-60 -60 Q-40 -40 -50 -10 M-20 -74 Q-6 -50 -18 -20 M60 -60 Q40 -36 50 -8"/>
  <path class="inkf" d="M-44 -104 Q-50 -168 0 -170 Q50 -168 44 -104 Q40 -76 0 -70 Q-40 -76 -44 -104Z"/>
  <path class="shade" d="M14 -168 Q50 -164 44 -104 Q40 -80 14 -72 Q30 -110 14 -168Z"/>
  <path class="ink" d="M-46 -150 q-14 -18 -4 -34 q4 14 14 12 q-6 -22 12 -30 q0 16 12 14 q2 -22 22 -20 q-6 14 6 20 q10 -18 26 -10 q-12 10 -2 22 q16 -6 18 12 q-12 0 -8 14"/>
  <path class="ink bold" d="M-30 -138 Q-12 -128 0 -136 Q12 -128 30 -138"/>
  <ellipse class="eye" cx="0" cy="-122" rx="16" ry="10"/>
  <circle class="dot" cx="0" cy="-122" r="6"/>
  <path class="ink thin" d="M-18 -112 q18 6 36 0"/>
  <path class="ink" d="M-4 -112 Q-10 -98 0 -96 Q8 -96 6 -102"/>
  <path class="ink" d="M-34 -96 Q-30 -60 0 -54 Q30 -60 34 -96"/>
  <path class="ink thin" d="M-26 -88 l4 18 M-14 -86 l2 22 M0 -86 v24 M14 -86 l-2 22 M26 -88 l-4 18"/>
  <path class="ink" d="M-18 -90 Q0 -82 18 -90"/>
  <path class="inkf" d="M-12 -90 l3 8 l3 -8Z M6 -90 l3 8 l3 -8Z"/>
</g>`;

/** 키르케: 지팡이를 든 마녀와 돼지로 변한 선원 */
export const CIRCE = `<g class="art">
  <path class="ink" d="M26 0 V-150"/>
  <circle class="inkf" cx="26" cy="-156" r="7"/>
  <path class="ink thin" d="M26 -170 v-8 M14 -164 l-6 -5 M38 -164 l6 -5 M12 -152 h-8 M40 -152 h8"/>
  <path class="inkf" d="M-10 -116 Q-16 -60 -40 0 H32 Q14 -60 10 -116Z"/>
  <path class="hatch-lines" d="M-30 -4 L-12 -90 M-18 -4 L-4 -96 M-4 -4 L2 -100"/>
  <path class="ink" d="M8 -104 Q20 -110 24 -126"/>
  <path class="ink" d="M-8 -104 Q-26 -92 -30 -76"/>
  <path class="inkf" d="M-36 -78 Q-38 -66 -26 -66 L-24 -78Z"/>
  <circle class="inkf" cx="0" cy="-130" r="13"/>
  <path class="ink" d="M-12 -136 Q-28 -110 -20 -86 M12 -136 Q20 -122 16 -108 M-10 -140 Q0 -150 12 -138"/>
  <g transform="translate(76 0)">
    <path class="inkf" d="M-34 -26 Q-34 -48 -4 -48 Q26 -48 30 -28 Q30 -12 -4 -12 Q-34 -12 -34 -26Z"/>
    <path class="inkf" d="M28 -36 h12 v12 h-12"/>
    <circle class="dot" cx="35" cy="-30" r="1.8"/>
    <path class="inkf" d="M14 -46 l6 -12 l4 12"/>
    <circle class="dot" cx="18" cy="-38" r="2.2"/>
    <path class="ink" d="M-24 -14 v14 M-12 -12 v12 M10 -12 v12 M20 -14 v14"/>
    <path class="ink thin" d="M-34 -30 q-10 -4 -8 -12 q4 -6 8 0"/>
  </g>
</g>`;

/** 세이렌: 바위 위의 새 몸 여인. 노래가 음표로 흘러나온다 */
export const SIREN = `<g class="art">
  <path class="inkf" d="M-60 0 Q-52 -34 -14 -40 Q30 -46 52 -18 L62 0Z"/>
  <path class="hatch-lines" d="M-48 -4 l14 -24 M-36 -4 l14 -30 M24 -4 l12 -26 M36 -4 l12 -18"/>
  <path class="inkf" d="M-6 -70 Q-48 -128 -84 -116 Q-60 -108 -54 -96 Q-72 -96 -76 -86 Q-50 -84 -40 -74 Q-52 -72 -54 -64 Q-26 -62 -6 -58Z"/>
  <path class="ink thin" d="M-20 -78 L-60 -108 M-22 -70 L-58 -88 M-20 -64 L-46 -70"/>
  <path class="inkf" d="M-22 -62 Q-24 -82 2 -82 Q28 -80 26 -60 Q20 -46 0 -46 Q-18 -46 -22 -62Z"/>
  <path class="inkf" d="M24 -66 L62 -64 L56 -58 L66 -54 L24 -54Z"/>
  <path class="ink thin" d="M-4 -46 l-3 8 l-5 2 M-4 -38 l2 3 M8 -46 l2 8 l5 2"/>
  <path class="inkf" d="M-10 -82 Q-12 -96 -6 -100 L6 -100 Q10 -94 8 -82Z"/>
  <circle class="inkf" cx="0" cy="-110" r="12"/>
  <path class="ink" d="M-11 -114 Q-20 -96 -16 -80 M10 -116 Q18 -102 14 -88 M-10 -118 Q0 -126 11 -116"/>
  <path class="ink" d="M38 -110 v-22 l14 -4 v20"/><circle class="dot" cx="34" cy="-110" r="5"/><circle class="dot" cx="48" cy="-114" r="5"/>
  <path class="ink" d="M70 -136 v-20"/><circle class="dot" cx="66" cy="-136" r="5"/>
</g>`;

/** 스킬라: 바위에서 뻗어 나온 여러 개의 뱀 머리 */
export const SCYLLA = `<g class="art">
  ${[
    [-46, -30, -84, -120],
    [-18, -36, -30, -150],
    [12, -36, 20, -146],
    [40, -30, 70, -112],
  ]
    .map(
      ([x0, y0, x1, y1], i) => `<path class="neck" d="M${x0} ${y0} Q${x0 + (i % 2 ? 26 : -26)} ${(y0 + y1) / 2} ${x1} ${y1}"/>
    <g transform="translate(${x1} ${y1}) rotate(${i < 2 ? -24 : 24})">
      <path class="inkf" d="M-12 6 Q-14 -14 2 -16 Q18 -14 22 -2 L8 0 L20 6 Q4 14 -12 6Z"/>
      <path class="ink thin" d="M10 -1 l2 4 M15 -1 l2 4"/><circle class="dot" cx="2" cy="-8" r="2.4"/>
    </g>`,
    )
    .join('')}
  <path class="inkf" d="M-70 0 Q-62 -40 -30 -44 Q0 -52 34 -42 Q62 -34 70 0Z"/>
  <path class="hatch-lines" d="M-58 -4 l12 -28 M-46 -4 l12 -34 M30 -4 l12 -30 M42 -4 l12 -22"/>
</g>`;

/** 카리브디스: 바다를 빨아들이는 소용돌이 (납작한 나선) */
export function charybdis(): string {
  const pts: string[] = [];
  for (let k = 0; k <= 160; k++) {
    const a = k * 0.16;
    const r = 4 + a * 7.6;
    pts.push(`${f(r * Math.cos(a))} ${f(r * 0.45 * Math.sin(a))}`);
  }
  return `<g class="art"><path class="ink" d="M${pts.join(' L')}"/>
    <path class="ink thin" d="M-200 10 q14 -8 28 0 M168 -12 q14 -8 28 0 M-160 54 q14 -8 28 0 M120 58 q14 -8 28 0"/></g>`;
}

/** 이타카 궁전: 계단·기둥·박공 지붕 */
export const PALACE = `<g class="art">
  <path class="inkf" d="M-76 0 H76 V-10 H-76Z M-68 -10 H68 V-20 H-68Z"/>
  ${[-54, -27, 0, 27, 54].map((x) => `<path class="inkf" d="M${x - 7} -20 V-84 H${x + 7} V-20Z"/><path class="ink thin" d="M${x - 2} -24 V-80 M${x + 3} -24 V-80"/>`).join('')}
  <path class="inkf" d="M-70 -84 H70 V-96 H-70Z"/>
  <path class="inkf" d="M-76 -96 L0 -136 L76 -96Z"/>
  <path class="hatch-lines" d="M-50 -100 L-20 -116 M-30 -100 L0 -118 M-10 -100 L20 -114"/>
  <path class="ink" d="M0 -136 V-166"/><path class="flag" d="M0 -166 L30 -158 L0 -150Z"/>
</g>`;

/** 바다뱀: 물결 위로 몸을 고리처럼 세 번 드러낸 비늘 괴물 */
export const SERPENT = `<g class="art">
  <path class="body" d="M-120 4 Q-110 -56 -80 -54 Q-52 -52 -50 4 M-30 4 Q-22 -70 10 -68 Q40 -66 42 4 M62 4 Q72 -48 96 -60 Q118 -70 128 -54"/>
  <path class="belly" d="M-120 4 Q-110 -56 -80 -54 Q-52 -52 -50 4 M-30 4 Q-22 -70 10 -68 Q40 -66 42 4 M62 4 Q72 -48 96 -60 Q118 -70 128 -54"/>
  <path class="ink thin" d="M-104 -40 l-8 -14 l12 6 l0 -14 l10 10 M-14 -56 l-6 -16 l12 8 l2 -16 l8 12 l6 -12 l4 14"/>
  <path class="inkf" d="M120 -66 Q138 -80 152 -66 L166 -60 L150 -52 L162 -44 Q140 -40 126 -46Z"/>
  <circle class="dot" cx="138" cy="-64" r="3"/>
  <path class="ink thin" d="M120 -72 l-6 -16 l12 8 l4 -14 l6 12 M152 -52 l4 6 M158 -48 l4 6"/>
  <path class="ink" d="M-140 6 q12 -8 24 0 q12 8 24 0 M-60 6 q12 -8 24 0 q12 8 24 0 M30 6 q12 -8 24 0 q12 8 24 0 M84 6 q12 -8 24 0"/>
</g>`;

/** 포세이돈의 삼지창: 파도에서 솟아오른다 */
export const TRIDENT = `<g class="art">
  <path class="inkf" d="M-4 0 V-130 H4 V0Z"/>
  <path class="inkf" d="M-34 -122 Q-34 -150 -30 -170 L-24 -150 Q-24 -136 0 -134 Q24 -136 24 -150 L30 -170 Q34 -150 34 -122 Q20 -112 0 -114 Q-20 -112 -34 -122Z"/>
  <path class="inkf" d="M-5 -134 V-176 L0 -194 L5 -176 V-134Z"/>
  <path class="ink" d="M-40 2 q10 -10 20 0 q10 10 20 0 q10 -10 20 0 q10 10 20 0"/>
</g>`;
