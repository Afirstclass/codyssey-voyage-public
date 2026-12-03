// 최종 시상식 폭죽 (D64): 시상대가 뜨는 순간 화면 위에서 금·대리석·포도주빛 불꽃이 터진다.
// 캔버스 하나에 입자를 그리고 끝나면 스스로 지운다. '동작 줄이기' 설정이면 터뜨리지 않는다
const COLORS = ['#f3d36b', '#e8b64c', '#fff4d6', '#c94f5f', '#8fd3ff'];

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

/** host 안에 캔버스를 깔고 durationMs 동안 폭죽을 터뜨린다 */
export function launchFireworks(host: HTMLElement, durationMs = 7000): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'fireworks';
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  const fit = () => {
    canvas.width = host.clientWidth;
    canvas.height = host.clientHeight;
  };
  fit();
  const sparks: Spark[] = [];
  const start = performance.now();
  let nextBurst = 0;

  /** 화면 위쪽 절반 어딘가에서 한 송이 */
  const burst = () => {
    const x = canvas.width * (0.15 + Math.random() * 0.7);
    const y = canvas.height * (0.1 + Math.random() * 0.35);
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const n = 70;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const speed = (canvas.height / 260) * (0.6 + Math.random() * 0.6);
      sparks.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 1, color });
    }
  };

  const frame = (t: number) => {
    const elapsed = t - start;
    if (elapsed < durationMs - 1500 && elapsed >= nextBurst) {
      burst();
      nextBurst = elapsed + 350 + Math.random() * 450;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of sparks) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += canvas.height / 9000; // 중력
      p.vx *= 0.985;
      p.life -= 0.012;
      if (p.life <= 0) continue;
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, canvas.height / 400), 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].life <= 0) sparks.splice(i, 1);
    if (elapsed < durationMs && canvas.isConnected) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
