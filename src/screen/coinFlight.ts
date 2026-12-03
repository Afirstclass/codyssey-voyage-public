// 금화 한 개가 포물선을 그리며 날아가는 연출 (결과 발표 금화 탑, 이벤트 두루마리가 같이 쓴다)
import { FLIGHT_MS } from '../games/reveal';

export interface Pt {
  x: number;
  y: number;
}

/** 요소의 가운데 (화면 좌표) */
export const centerOf = (el: Element): Pt => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/** from → to (화면 좌표)로 금화를 날린다. layer는 금화를 붙일 위치 기준 요소. 착지하면 금화는 사라진다 */
export function flyCoin(layer: HTMLElement, from: Pt, to: Pt, delay: number): void {
  const b = layer.getBoundingClientRect();
  const fx = from.x - b.left;
  const fy = from.y - b.top;
  const tx = to.x - b.left;
  const ty = to.y - b.top;
  const peak = Math.min(fy, ty) - innerHeight * 0.2;
  const coin = document.createElement('i');
  coin.className = 'coin-fly';
  layer.appendChild(coin);
  coin
    .animate(
      [
        { transform: `translate(${fx}px, ${fy}px) scale(.6)` },
        { transform: `translate(${(fx + tx) / 2}px, ${peak}px) scale(1.15) rotateY(360deg)`, offset: 0.45 },
        { transform: `translate(${tx}px, ${ty}px) scale(1) rotateY(720deg)` },
      ],
      { duration: FLIGHT_MS, delay, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'both' },
    )
    .finished.then(
      () => coin.remove(),
      () => coin.remove(),
    );
}
