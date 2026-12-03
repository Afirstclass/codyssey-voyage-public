// 스크린 상단 항로: 2D 캔버스 바다·배·날씨·카메라 (명세 4-1, 4-2)
import type { EventId } from '../engine/events';
import { activeTeams, slotResult } from '../state/actions';
import { slotOf } from '../state/phases';
import type { AppState } from '../state/types';

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const mix = (a: Rgb, b: Rgb, k: number): Rgb => a.map((x, i) => x + (b[i] - x) * k) as Rgb;
const css = (c: Rgb, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`;

/** 하늘 위·수평선, 바다 먼 곳·가까운 곳 */
const SKIES: Record<string, [string, string, string, string]> = {
  dawn: ['#262a55', '#c98a7a', '#2a3f6a', '#0f2547'],
  day: ['#3f7fc0', '#bfe2f2', '#2f7fb0', '#0f4a74'],
  dusk: ['#2c2350', '#e8875a', '#4a4a78', '#1a2d52'],
  night: ['#03081a', '#1b2d55', '#0d1f40', '#050f24'],
  storm: ['#151a20', '#4a5560', '#2a3a48', '#0e1a24'],
  morning: ['#6fb2e0', '#ffe2ae', '#3a8cc0', '#145782'],
};

export const STOPS = ['트로이', '키클롭스 섬', '키르케 섬', '세이렌 바위', '스킬라·카리브디스', '이타카'];

type Weather = 'none' | 'storm' | 'wind' | 'fog' | 'pirates';
const EVENT_WEATHER: Partial<Record<EventId, Weather>> = { poseidon: 'storm', fairWind: 'wind', athena: 'wind', fog: 'fog', pirates: 'pirates' };

interface Ship {
  id: number;
  name: string;
  color: string;
  /** 화면에 그리는 현재 위치(0~1)와 목표 위치 */
  shown: number;
  target: number;
  /** 정박 연출: 이 시각(초)부터 항구로 들어간다 */
  dockAt?: number;
}

interface Coin {
  x: number;
  y: number;
  vy: number;
  landY: number;
  life: number;
}

export class SeaScene {
  private ctx: CanvasRenderingContext2D;
  private ships = new Map<number, Ship>();
  private order: number[] = [];
  private sky: Rgb[] = SKIES.dawn.map(hex);
  private skyTarget: Rgb[] = this.sky;
  private weather: Weather = 'none';
  private night = false;
  private coins: Coin[] = [];
  private flash = 0;
  /** 이 시각까지 배 목표 위치를 고정 (금화가 먼저 떨어지고 배가 움직이도록) */
  private holdUntil = 0;
  private pendingPayout = false;
  /** 카메라 훑기: 꼴찌 배 → 선두 배 */
  private sweep: { from: number; to: number; start: number } | null = null;
  private w = 0;
  private h = 0;

  /** 전체 화면 장면(게임·이벤트 벽·결과 발표 등)이 바다를 다 덮는 동안은 그리지 않는다 (성능, 3단계 측정) */
  paused = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    const loop = (t: number) => {
      if (!this.paused) this.draw(t / 1000);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private resize() {
    const dpr = window.devicePixelRatio || 1;
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** 이타카 입항: 주어진 순서(1등 먼저)대로 stepSec 간격으로 한 척씩 항구로 */
  /** 입항 예약: 묶음마다 stepSec 간격, 같은 묶음(공동 순위)의 배는 함께 들어온다 (D64) */
  startArrival(groups: number[][], delaySec: number, stepSec: number) {
    const now = performance.now() / 1000;
    groups.forEach((g, i) => {
      for (const id of g) {
        const ship = this.ships.get(id);
        if (ship) ship.dockAt = now + delaySec + i * stepSec;
      }
    });
  }

  /** 결과 확정 신호를 받으면 다음 상태에서 금화 낙하 + 카메라 훑기 */
  beginPayout() {
    this.pendingPayout = true;
  }

  setState(s: AppState, sky: string, progress: (coins: number) => number) {
    this.skyTarget = SKIES[sky].map(hex);
    this.night = sky === 'night';
    const slot = slotOf(s.phase);
    const e = slot ? slotResult(s, slot)?.eventId : undefined;
    this.weather = e ? (EVENT_WEATHER[e] ?? 'none') : sky === 'storm' ? 'storm' : 'none';

    const teams = activeTeams(s);
    this.order = teams.map((t) => t.id);
    for (const t of teams) {
      const ship = this.ships.get(t.id) ?? { id: t.id, name: t.name, color: t.color, shown: -0.08, target: 0 };
      ship.name = t.name;
      ship.color = t.color;
      ship.target = progress(s.ledger.coins[t.id]);
      this.ships.set(t.id, ship);
    }
    for (const id of [...this.ships.keys()]) if (!this.order.includes(id)) this.ships.delete(id);

    if (this.pendingPayout) {
      this.pendingPayout = false;
      const now = performance.now() / 1000;
      this.holdUntil = now + 1.3;
      for (const [id, d] of Object.entries(s.lastDelta)) {
        const lane = this.order.indexOf(Number(id));
        if (lane < 0 || d <= 0) continue;
        const ship = this.ships.get(Number(id))!;
        for (let k = 0; k < Math.min(d, 12); k++) {
          this.coins.push({ x: this.xOf(ship.shown) + (Math.random() - 0.5) * 30, y: -20 - Math.random() * 120, vy: 0, landY: this.laneY(lane) - 10, life: 1 });
        }
      }
      // 꼴찌(금화 최소) → 선두(금화 최대)
      const sorted = [...this.ships.values()].sort((a, b) => a.target - b.target);
      this.sweep = { from: sorted[0].target, to: sorted[sorted.length - 1].target, start: now + 0.8 };
    }
  }

  // 항로 좌표: 좌우 여백을 둔 x, 레인별 y
  private xOf = (p: number) => this.w * 0.05 + p * this.w * 0.88;
  private horizon = () => this.h * 0.2;
  private laneY = (i: number) => {
    const n = Math.max(this.order.length, 1);
    return this.h * 0.32 + (this.h * 0.62 * (i + 0.5)) / n;
  };

  private draw(t: number) {
    const { ctx, w, h } = this;
    if (!w || !h) return;
    this.sky = this.sky.map((c, i) => mix(c, this.skyTarget[i], 0.02));
    const [skyTop, skyLow, seaFar, seaNear] = this.sky;
    const hz = this.horizon();

    // 카메라: 훑는 동안 1.7배 확대 후 이동
    let zoom = 1;
    let cx = w / 2;
    /** 카메라 확대 진행도 0~1. 확대되면 섬 이름이 상단 상태줄 쪽으로 밀려 올라가므로 그만큼 흐리게 한다 */
    let zoomIn = 0;
    if (this.sweep) {
      const k = t - this.sweep.start;
      const total = 4.5;
      if (k > total) this.sweep = null;
      else if (k > 0) {
        const ease = (x: number) => x * x * (3 - 2 * x);
        const inOut = Math.min(1, k / 0.8, (total - k) / 0.8);
        zoomIn = ease(Math.max(0, inOut));
        zoom = 1 + 0.7 * zoomIn;
        const p = this.sweep.from + (this.sweep.to - this.sweep.from) * ease(Math.min(1, Math.max(0, (k - 0.5) / (total - 1.3))));
        cx = this.xOf(p) * ease(Math.max(0, inOut)) + (w / 2) * (1 - ease(Math.max(0, inOut)));
      }
    }

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h * 0.55);
    ctx.scale(zoom, zoom);
    ctx.translate(-cx, -h * 0.55);

    // 하늘 (카메라 확대에도 화면을 덮도록 넉넉히)
    let g = ctx.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, css(skyTop));
    g.addColorStop(1, css(skyLow));
    ctx.fillStyle = g;
    ctx.fillRect(-w, -h, w * 3, hz + h);
    if (this.night) this.drawNight(t, hz);

    // 바다
    g = ctx.createLinearGradient(0, hz, 0, h);
    g.addColorStop(0, css(seaFar));
    g.addColorStop(1, css(seaNear));
    ctx.fillStyle = g;
    ctx.fillRect(-w, hz, w * 3, h * 2);

    this.drawIslands(hz, 1 - zoomIn);
    this.drawWaves(t, hz, seaNear);
    if (this.weather === 'pirates') this.drawPirate(t, hz);

    // 배: 고정 시간이 지나면 목표로 부드럽게 이동
    const moving = t > this.holdUntil;
    const labels = this.order.map((id, lane) => {
      const s = this.ships.get(id)!;
      const docking = s.dockAt === undefined || t >= s.dockAt;
      if (moving && docking) s.shown += (s.target - s.shown) * (s.dockAt ? 0.05 : 0.025);
      return this.drawShip(s, lane, t);
    });
    this.drawLabels(labels);

    this.drawCoins();
    ctx.restore();

    // 화면 고정 날씨
    if (this.weather === 'storm') this.drawStorm(t);
    if (this.weather === 'wind') this.drawWind(t);
    if (this.weather === 'fog') this.drawFog(t);
  }

  private drawIslands(hz: number, labelAlpha: number) {
    const { ctx } = this;
    STOPS.forEach((name, i) => {
      const x = this.xOf(i / (STOPS.length - 1));
      ctx.fillStyle = 'rgba(10,20,30,0.55)';
      ctx.beginPath();
      ctx.ellipse(x, hz + 2, 46, 12, 0, Math.PI, 0);
      ctx.ellipse(x - 10, hz, 22, 20, 0, Math.PI, 0);
      ctx.fill();
      ctx.font = `${Math.round(this.h * 0.045)}px 'Song Myung', 'Gowun Batang', serif`;
      ctx.textAlign = 'center';
      // 그림자(shadowBlur) 대신 어두운 외곽선: 매 프레임 흐림 계산을 하지 않아 가볍다
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(0,0,0,${0.45 * labelAlpha})`;
      ctx.strokeText(name, x, hz - 24);
      ctx.fillStyle = `rgba(242,232,210,${labelAlpha})`;
      ctx.fillText(name, x, hz - 24);
    });
  }

  private drawWaves(t: number, hz: number, near: Rgb) {
    const { ctx, w, h } = this;
    const light = mix(near, [255, 255, 255], 0.35);
    for (let k = 0; k < 9; k++) {
      const y = hz + ((h - hz) * (k + 0.6)) / 9;
      const amp = 2 + k * 0.6;
      ctx.strokeStyle = css(light, 0.08 + k * 0.012);
      ctx.lineWidth = 1 + k * 0.15;
      ctx.beginPath();
      for (let x = -w; x <= w * 2; x += 16) {
        const yy = y + Math.sin(x * 0.012 + t * (0.8 + k * 0.08) + k) * amp;
        if (x === -w) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }

  private drawShip(s: Ship, lane: number, t: number) {
    const { ctx } = this;
    const n = Math.max(this.order.length, 1);
    // 원근감: 위 레인일수록 작게. 레인 높이에 맞춰 키우되 너무 커지지 않게
    const scale = (0.8 + 0.2 * (lane / Math.max(n - 1, 1))) * Math.min(1.8, (this.h * 0.62) / n / 30);
    const storm = this.weather === 'storm';
    const x = this.xOf(s.shown);
    const y = this.laneY(lane) + Math.sin(t * 1.6 + lane) * (storm ? 4 : 1.5);
    const tilt = Math.sin(t * 1.3 + lane * 0.7) * (storm ? 0.12 : 0.03);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(scale, scale);
    // 선체
    ctx.fillStyle = '#3b2a1e';
    ctx.beginPath();
    ctx.moveTo(-26, -6);
    ctx.lineTo(28, -6);
    ctx.lineTo(18, 6);
    ctx.lineTo(-18, 6);
    ctx.closePath();
    ctx.fill();
    // 돛대
    ctx.strokeStyle = '#2a1c12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(0, -44);
    ctx.stroke();
    // 팀 색 돛 (바람에 부풀기)
    const billow = 8 + Math.sin(t * 2 + lane) * 2 + (this.weather === 'wind' ? 6 : 0);
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.moveTo(1, -42);
    ctx.quadraticCurveTo(1 + billow * 2, -26, 1, -10);
    ctx.lineTo(-18, -12);
    ctx.quadraticCurveTo(-18 + billow, -27, -16, -40);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // 깃발
    ctx.fillStyle = s.color;
    ctx.fillRect(0, -50, 10, 6);
    ctx.restore();
    return { name: s.name, x, y, scale };
  }

  /**
   * 배 이름표. 기본은 배 오른쪽이고, 가까운 레인의 다른 배가 오른쪽 이름표 자리를 막으면 배 왼쪽으로 넘긴다.
   * 배를 다 그린 뒤에 그려서 이름표가 다른 배의 돛에 가리지 않게 한다
   */
  private drawLabels(labels: { name: string; x: number; y: number; scale: number }[]) {
    const { ctx } = this;
    const gap = (this.h * 0.62) / Math.max(this.order.length, 1);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,.75)';
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    for (const l of labels) {
      ctx.font = `700 ${Math.round(Math.max(18, 20 * l.scale))}px 'Gowun Batang', serif`;
      const right = l.x + 32 * l.scale;
      const end = right + ctx.measureText(l.name).width;
      // 위·아래 한 레인 남짓 안에서, 이름표가 차지할 가로 구간에 다른 배가 있으면 막힌 것
      const blocked = labels.some((o) => o !== l && Math.abs(o.y - l.y) < gap * 1.6 && o.x > l.x && o.x - 26 * o.scale < end);
      ctx.textAlign = blocked ? 'right' : 'left';
      const tx = blocked ? l.x - 28 * l.scale : right;
      ctx.strokeText(l.name, tx, l.y - 4);
      ctx.fillText(l.name, tx, l.y - 4);
    }
  }

  private drawCoins() {
    const { ctx } = this;
    this.coins = this.coins.filter((c) => c.life > 0);
    for (const c of this.coins) {
      if (c.y < c.landY) {
        c.vy += 0.5;
        c.y = Math.min(c.landY, c.y + c.vy);
      } else c.life -= 0.03;
      ctx.globalAlpha = Math.max(0, c.life);
      ctx.fillStyle = '#e8b64c';
      ctx.strokeStyle = '#9c6b1f';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 6, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawNight(t: number, hz: number) {
    const { ctx, w } = this;
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 60; i++) {
      const x = ((i * 977) % 1000) / 1000 * w;
      const y = ((i * 613) % 1000) / 1000 * hz * 0.9;
      ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t * 0.8 + i));
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f4ecd0';
    ctx.beginPath();
    ctx.arc(w * 0.82, hz * 0.45, hz * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawStorm(t: number) {
    const { ctx, w, h } = this;
    ctx.fillStyle = 'rgba(10,15,25,0.25)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(200,215,230,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 140; i++) {
      const x = ((i * 137 + t * 900) % (w + 100)) - 50;
      const y = ((i * 89 + t * 1400) % (h + 60)) - 30;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 18);
    }
    ctx.stroke();
    // 번개: 가끔 화면 전체가 번쩍
    if (Math.random() < 0.006) this.flash = 1;
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.flash * 0.6})`;
      ctx.fillRect(0, 0, w, h);
      this.flash -= 0.08;
    }
  }

  private drawWind(t: number) {
    const { ctx, w, h } = this;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 18; i++) {
      const x = ((i * 211 + t * 420) % (w + 300)) - 150;
      const y = h * 0.15 + ((i * 97) % 100) / 100 * h * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 60, y - 8, x + 120, y);
      ctx.stroke();
    }
  }

  private drawFog(t: number) {
    const { ctx, w, h } = this;
    for (let i = 0; i < 4; i++) {
      const x = ((t * 30 * (i + 1)) % (w * 2)) - w;
      const g = ctx.createRadialGradient(x + w / 2, h * (0.3 + i * 0.15), 0, x + w / 2, h * (0.3 + i * 0.15), w * 0.6);
      g.addColorStop(0, 'rgba(230,235,240,0.45)');
      g.addColorStop(1, 'rgba(230,235,240,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private drawPirate(t: number, hz: number) {
    const { ctx, w } = this;
    const x = w * 1.1 - ((t * 60) % (w * 1.3));
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.moveTo(x - 50, hz + 14);
    ctx.lineTo(x + 50, hz + 14);
    ctx.lineTo(x + 36, hz + 26);
    ctx.lineTo(x - 36, hz + 26);
    ctx.fill();
    ctx.fillRect(x - 2, hz - 40, 3, 54);
    ctx.beginPath();
    ctx.moveTo(x, hz - 38);
    ctx.lineTo(x + 34, hz - 14);
    ctx.lineTo(x, hz + 8);
    ctx.fill();
  }
}
