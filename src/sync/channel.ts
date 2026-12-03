// 진행자 창 → 스크린 창 실시간 동기화 (BroadcastChannel)
import type { AppState } from '../state/types';

/** 스크린 연출 신호 (컷신, 룰렛 결과 등 상태만으로 표현하기 어려운 순간 효과) */
export type Cue = { kind: string; [key: string]: unknown };

type Message = { type: 'state'; state: AppState } | { type: 'request' } | { type: 'cue'; cue: Cue };

export function openSync(name = 'codyssey-voyage') {
  const ch = new BroadcastChannel(name);
  const handlers = { state: [] as ((s: AppState) => void)[], request: [] as (() => void)[], cue: [] as ((c: Cue) => void)[] };

  ch.onmessage = (e: MessageEvent<Message>) => {
    const m = e.data;
    if (m.type === 'state') handlers.state.forEach((fn) => fn(m.state));
    else if (m.type === 'request') handlers.request.forEach((fn) => fn());
    else handlers.cue.forEach((fn) => fn(m.cue));
  };

  const post = (m: Message) => ch.postMessage(m);
  return {
    /** 진행자 창: 상태가 바뀔 때마다 전송 */
    publish: (state: AppState) => post({ type: 'state', state }),
    /** 스크린 창: 열릴 때 최신 상태 요청 */
    request: () => post({ type: 'request' }),
    cue: (cue: Cue) => post({ type: 'cue', cue }),
    onState: (fn: (s: AppState) => void) => void handlers.state.push(fn),
    onRequest: (fn: () => void) => void handlers.request.push(fn),
    onCue: (fn: (c: Cue) => void) => void handlers.cue.push(fn),
    close: () => ch.close(),
  };
}

export type Sync = ReturnType<typeof openSync>;
