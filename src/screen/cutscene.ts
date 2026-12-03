// 전체화면 컷신: 오프닝(승선), 구간 전환(각 항해 시작). 명화 파일이 없으면 그라데이션 화면으로 대신한다
import type { PhaseId } from '../state/types';
import { DEPART_MS } from './departureScene';
import { MAP_MS, mapLeg } from './voyageMap';

export interface Cutscene {
  /** public/assets/art/ 아래 파일 */
  art: string;
  /** 명화가 없을 때 쓰는 배경 */
  fallback: string;
  kicker: string;
  title: string;
  lines: string[];
  ms: number;
}

export const CUTSCENES: Partial<Record<PhaseId, Cutscene>> = {
  boarding: {
    art: 'opening.jpg',
    fallback: 'linear-gradient(#1d2350, #c98a7a 55%, #0f2547 56%, #081a33)',
    kicker: 'CODYSSEY',
    title: '귀향의 항해',
    lines: ['트로이를 떠난 지 열흘, 함대는 고향 이타카를 향해 돛을 올린다.', '바다는 드라크마를 가장 많이 모은 배에게 먼저 길을 내어 준다.'],
    ms: 14000,
  },
  voyage1: {
    art: 'voyage1.jpg',
    fallback: 'linear-gradient(#3f7fc0, #bfe2f2 55%, #2f7fb0 56%, #0f4a74)',
    kicker: '첫 번째 항해',
    title: '키클롭스 섬',
    lines: ['외눈박이 거인의 동굴. 가까이 볼수록 정체는 흐려진다.'],
    ms: 6000,
  },
  voyage2: {
    art: 'voyage2.jpg',
    fallback: 'linear-gradient(#2c2350, #e8875a 55%, #4a4a78 56%, #1a2d52)',
    kicker: '두 번째 항해',
    title: '키르케 섬',
    lines: ['마녀의 섬에서는 말이 통하지 않는다. 몸짓만이 길을 연다.'],
    ms: 6000,
  },
  voyage3: {
    art: 'voyage3.jpg',
    fallback: 'linear-gradient(#03081a, #1b2d55 55%, #0d1f40 56%, #050f24)',
    kicker: '세 번째 항해',
    title: '세이렌 바위',
    lines: ['어디선가 노래가 들려온다. 단 1초, 귀를 기울여라.'],
    ms: 6000,
  },
  voyage4: {
    art: 'voyage4.jpg',
    fallback: 'linear-gradient(#151a20, #4a5560 55%, #2a3a48 56%, #0e1a24)',
    kicker: '마지막 항해',
    title: '스킬라와 카리브디스',
    lines: ['괴물과 소용돌이 사이. 옳은 쪽을 고른 배만 살아남는다.'],
    ms: 6000,
  },
  arrival: {
    art: 'arrival.jpg',
    fallback: 'linear-gradient(#6fb2e0, #ffe2ae 55%, #3a8cc0 56%, #145782)',
    kicker: '귀향',
    title: '이타카',
    lines: ['마침내 고향의 해안이 보인다. 가장 먼저 닻을 내릴 배는 어디인가.'],
    ms: 6000,
  },
};

/**
 * 단계에 막 들어왔을 때 스크린 연출(지도 → 명화 컷신, 출항 소라고동)이 덮는 시간(ms). 연출이 없으면 0.
 * 진행자 창이 '연출 중 첫 Space는 연출만 끝내기'를 판단하는 데 쓴다 (screen.ts playCutscene과 같은 순서)
 */
export function cutsceneLength(phase: PhaseId): number {
  if (phase === 'departure') return DEPART_MS;
  const art = CUTSCENES[phase]?.ms ?? 0;
  return mapLeg(phase) ? MAP_MS + art : art;
}

export function cutsceneHtml(c: Cutscene): string {
  return `<div class="cutscene" style="--ms:${c.ms}ms">
    <div class="art-fill" style="background-image:url('assets/art/${c.art}'), ${c.fallback}"></div>
    <div class="art" style="background-image:url('assets/art/${c.art}')"></div>
    <div class="bars"></div>
    <div class="titles"><p class="kicker">${c.kicker}</p><h1>${c.title}</h1>
      ${c.lines.map((l) => `<p class="narr" data-text="${l}"></p>`).join('')}
    </div>
  </div>`;
}

/** 내레이션 자막을 한 글자씩 (명세 4-2). 줄 사이에 잠깐 쉰다 */
export function typewrite(root: HTMLElement): () => void {
  const lines = [...root.querySelectorAll<HTMLElement>('.narr')];
  let li = 0;
  let ci = 0;
  let wait = 18; // 제목이 먼저 뜨도록 약 1초 대기
  const id = setInterval(() => {
    if (wait-- > 0) return;
    const el = lines[li];
    if (!el) return clearInterval(id);
    const text = el.dataset.text!;
    el.textContent = text.slice(0, ++ci);
    if (ci >= text.length) {
      li++;
      ci = 0;
      wait = 12;
    }
  }, 60);
  return () => clearInterval(id);
}
