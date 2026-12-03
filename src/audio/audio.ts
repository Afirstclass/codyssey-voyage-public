// 오디오는 진행자 창에서만 재생한다 (진행자 클릭 = 사용자 동작이라 자동 재생 차단을 피함, docs/decisions.md D10)
import type { BgmTrack } from './bgm';

// ---------- 노래 퀴즈 음원 ----------

// 0.1초 단위로 끊어 들려줘야 해서 Web Audio로 재생한다.
// <audio>의 #t=시작,끝 은 끝 지점을 timeupdate(약 0.25초 간격)로 확인해 0.1초 길이를 정확히 못 자른다.
// AudioBufferSourceNode.start(시각, 위치, 길이)는 샘플 단위로 정확하다

/** 디코딩한 음원 (경로별). 같은 곡을 다시 들려줄 때 바로 재생되도록 */
const buffers = new Map<string, Promise<AudioBuffer>>();
let clipNode: AudioBufferSourceNode | null = null;

const audioCtx = () => (ctx ??= new AudioContext());

/** 음원을 받아 디코딩해 둔다 (문제가 시작될 때 미리 불러 첫 재생 지연을 없앤다). 실패하면 다음에 다시 시도 */
export function preloadClip(src: string): Promise<AudioBuffer> {
  let p = buffers.get(src);
  if (!p) {
    // 디코딩한 곡은 수십 MB라 지금 문제 곡 하나만 둔다 (9곡이 쌓여 메모리가 수백 MB가 되지 않게)
    buffers.clear();
    p = fetch(src)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((b) => audioCtx().decodeAudioData(b));
    p.catch(() => buffers.delete(src));
    buffers.set(src, p);
  }
  return p;
}

/** 음원의 start초부터 sec초만 재생. 앞서 재생 중인 구간은 끊는다 (버튼을 연달아 눌러도 겹치지 않게) */
export async function playSegment(src: string, start: number, sec: number): Promise<void> {
  stopClip();
  const c = audioCtx();
  // 첫 클릭 전에는 브라우저가 소리를 막아 두므로 진행자 동작(클릭·키)에서 깨운다
  if (c.state === 'suspended') await c.resume();
  const buf = await preloadClip(src);
  stopClip(); // 디코딩을 기다리는 사이 다른 버튼을 눌렀을 수 있다
  const node = c.createBufferSource();
  node.buffer = buf;
  node.connect(c.destination);
  node.start(0, start, sec);
  clipNode = node;
}

export function stopClip(): void {
  try {
    clipNode?.stop();
  } catch {
    // 이미 끝난 구간
  }
  clipNode = null;
}

// ---------- BGM: 2초 크로스페이드 (S-03) ----------

const FADE_MS = 2000;

interface Playing {
  track: BgmTrack;
  el: HTMLAudioElement;
}

let current: Playing | null = null;
let targetVolume = 0;
/** 파일이 없거나 재생 못 한 곡 (진행자 창에 표시) */
export const missingBgm = new Set<BgmTrack>();

/** 곡마다 진행 중인 페이드 (새 페이드를 시작하면 이전 것을 멈춰 볼륨이 두 목표 사이에서 흔들리지 않게) */
const fades = new Map<HTMLAudioElement, number>();

/** el의 볼륨을 ms 동안 to까지 바꾼다. 0이 되면 정지 */
function fade(el: HTMLAudioElement, to: number, ms: number) {
  cancelAnimationFrame(fades.get(el) ?? 0);
  const from = el.volume;
  const start = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - start) / ms);
    el.volume = from + (to - from) * k;
    if (k < 1) fades.set(el, requestAnimationFrame(step));
    else {
      fades.delete(el);
      if (to === 0) el.pause();
    }
  };
  fades.set(el, requestAnimationFrame(step));
}

/** 브라우저가 첫 조작 전 재생을 막으면, 다음 클릭이나 키 입력 때 다시 시도 (진행자가 Space만 눌러도 BGM이 시작되도록) */
function playWhenAllowed(el: HTMLAudioElement) {
  el.play().catch(() => {
    const retry = () => {
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
      el.play().catch(() => {});
    };
    window.addEventListener('pointerdown', retry);
    window.addEventListener('keydown', retry);
  });
}

/** 틀어야 할 곡과 최종 볼륨(0~1)을 받아 맞춘다. 같은 곡이면 볼륨만 0.5초에 걸쳐 조정 */
export function setBgm(track: BgmTrack | null, volume: number): void {
  if (current?.track === track) {
    // 같은 곡: 볼륨이 바뀔 때만 0.5초 페이드 (상태가 바뀔 때마다 불리므로 같은 값이면 아무것도 안 함)
    if (current && volume !== targetVolume) fade(current.el, volume, 500);
    targetVolume = volume;
    return;
  }
  targetVolume = volume;
  if (current) fade(current.el, 0, FADE_MS);
  current = null;
  if (!track) return;

  const el = new Audio(`assets/bgm/${track}.mp3`);
  el.loop = true;
  el.volume = 0;
  el.addEventListener('error', () => missingBgm.add(track), { once: true });
  current = { track, el };
  playWhenAllowed(el);
  fade(el, targetVolume, FADE_MS);
}

// ---------- 효과음 (S-02): 파일이 있으면 파일, 없으면 Web Audio로 합성 ----------

/** firework·cheer는 최종 시상식 (D64). 환호(cheer)는 합성하면 잡음 같아서 파일이 있을 때만 낸다.
 * correct는 몸으로 말해요 맞힘·확대 사진 정답 공개 (D67) */
export type Sfx = 'coin' | 'roulette' | 'horn' | 'tick' | 'thunder' | 'firework' | 'cheer' | 'correct' | 'heartbeat' | 'drumroll' | 'bubble' | 'pop' | 'poof';

const sfxFiles = new Map<Sfx, string>();
let ctx: AudioContext | null = null;

/** public/assets/sfx/<이름>.mp3 가 실제 오디오 파일인지 확인 (미리보기 서버는 없는 경로에 index.html을 돌려줌) */
export async function detectSfxFiles(): Promise<void> {
  for (const name of ['coin', 'roulette', 'horn', 'tick', 'thunder', 'firework', 'cheer', 'correct', 'heartbeat', 'drumroll', 'bubble', 'pop', 'poof'] as Sfx[]) {
    try {
      const res = await fetch(`assets/sfx/${name}.mp3`, { method: 'HEAD' });
      if (res.ok && res.headers.get('content-type')?.startsWith('audio')) sfxFiles.set(name, `assets/sfx/${name}.mp3`);
    } catch {
      // 파일 없음 → 합성음 사용
    }
  }
}

function tone(type: OscillatorType, freq: number, at: number, dur: number, gain: number, endFreq = freq) {
  const c = (ctx ??= new AudioContext());
  const o = c.createOscillator();
  const g = c.createGain();
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = type === 'sawtooth' ? 900 : 8000;
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + at);
  o.frequency.exponentialRampToValueAtTime(endFreq, c.currentTime + at + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + at);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + at + Math.min(0.02, dur / 4) + (type === 'sawtooth' ? 0.25 : 0));
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + dur);
  o.connect(f).connect(g).connect(c.destination);
  o.start(c.currentTime + at);
  o.stop(c.currentTime + at + dur + 0.05);
}

/** 짧은 잡음 한 번 (드럼롤 한 타) */
function noise(at: number, dur: number, gain: number) {
  const c = (ctx ??= new AudioContext());
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  src.buffer = buf;
  f.type = 'bandpass';
  f.frequency.value = 900;
  g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(c.currentTime + at);
}

/**
 * 조타륜이 도는 동안의 드럼롤 (D68). ms 동안 점점 커지고, 끝나면 멈춘다.
 * drumroll.mp3가 있으면 그 파일을 ms 동안 틀고 끝에 짧게 줄여 끈다. 돌려준 함수를 부르면 바로 멈춘다(건너뛰기)
 */
export function startDrumroll(volume: number, ms: number): () => void {
  const file = sfxFiles.get('drumroll');
  if (file) {
    const el = new Audio(file);
    el.loop = true;
    el.volume = volume;
    el.play().catch(() => {});
    const stop = () => el.pause();
    const id = window.setTimeout(stop, ms);
    return () => (clearTimeout(id), stop());
  }
  const v = Math.max(0.05, volume) * 0.5;
  const ids: number[] = [];
  // 45ms마다 한 타를 0.3초 단위로 미리 예약 (건너뛰면 남은 예약을 지운다)
  for (let at = 0; at < ms; at += 300) {
    ids.push(
      window.setTimeout(() => {
        for (let k = 0; k < 300 && at + k < ms; k += 45) noise(k / 1000, 0.05, v * (0.25 + 0.75 * ((at + k) / ms)));
      }, at),
    );
  }
  return () => ids.forEach(clearTimeout);
}

export function playSfx(name: Sfx, volume: number): void {
  const file = sfxFiles.get(name);
  if (file) {
    const el = new Audio(file);
    el.volume = volume;
    el.play().catch(() => {});
    return;
  }
  if (name === 'cheer') return;
  const v = Math.max(0.05, volume) * 0.5;
  if (name === 'firework') {
    // 폭죽: 낮게 '퉁' 터지고 높은 '타닥' 소리가 흩어진다
    tone('sine', 140, 0, 0.5, v, 45);
    for (let i = 0; i < 6; i++) tone('square', 2200 + Math.random() * 1600, 0.12 + i * 0.07 + Math.random() * 0.04, 0.03, v * 0.25, 1200);
  } else if (name === 'heartbeat') {
    // 심장박동 (D68): 낮게 '쿵-쿵' 두 번
    tone('sine', 70, 0, 0.16, v * 1.6, 40);
    tone('sine', 62, 0.2, 0.2, v * 1.2, 38);
  } else if (name === 'drumroll') {
    startDrumroll(volume, 1500);
  } else if (name === 'correct') {
    // 정답 '띠로링': 도·미·솔·도 빠르게 올라가는 밝은 화음
    [1047, 1319, 1568, 2093].forEach((f, i) => tone('triangle', f, i * 0.07, i === 3 ? 0.5 : 0.16, v));
  } else if (name === 'coin') {
    // 금화: 짧고 높은 두 음
    tone('triangle', 1319, 0, 0.12, v);
    tone('triangle', 1976, 0.08, 0.35, v);
  } else if (name === 'roulette') {
    // 룰렛 정지: 딸깍 + 종소리
    tone('square', 220, 0, 0.05, v * 0.6, 110);
    tone('sine', 880, 0.06, 0.6, v);
    tone('sine', 1320, 0.06, 0.6, v * 0.5);
  } else if (name === 'bubble') {
    // 솥 끓는 소리 (D69): 낮은 '보글' 한 방울. 높이를 조금씩 달리해 여러 방울처럼
    const f = 180 + Math.random() * 160;
    tone('sine', f, 0, 0.09, v * 0.35, f * 2.2);
  } else if (name === 'pop') {
    // 거품 터짐 '톡': 짧고 높게 튀어 오르는 소리
    tone('sine', 600, 0, 0.06, v * 0.8, 1800);
    noise(0, 0.03, v * 0.4);
  } else if (name === 'poof') {
    // 당첨 거품이 터지며 이름이 드러날 때 '펑' + 반짝이는 화음
    tone('sine', 160, 0, 0.45, v * 1.2, 50);
    noise(0, 0.25, v * 0.6);
    [784, 988, 1319].forEach((f, i) => tone('triangle', f, 0.08 + i * 0.06, 0.6, v * 0.45));
  } else if (name === 'tick') {
    // 추첨 톡: 나무를 가볍게 두드리는 낮고 둥근 소리 (예전 높은 사각파 '딱'은 조타륜에서 너무 시끄러웠다)
    tone('sine', 700, 0, 0.05, v * 0.3, 420);
  } else if (name === 'thunder') {
    // 번개: 낮게 우르릉 떨어지는 소리
    tone('sawtooth', 90, 0, 1.4, v, 40);
    tone('square', 60, 0.05, 1.2, v * 0.5, 30);
  } else {
    // 뱃고동: 낮고 긴 화음
    tone('sawtooth', 110, 0, 1.8, v);
    tone('sawtooth', 165, 0, 1.8, v * 0.6);
  }
}
