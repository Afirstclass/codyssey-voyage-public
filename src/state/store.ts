// 상태 저장소: 모든 변경 직후 localStorage 저장(L-01), 로그(L-04), 되돌리기(L-05)
import { ledgerTotal, TOTAL_COINS, type Delta } from '../engine/ledger';
import { normalizeState } from './backup';
import type { AppState } from './types';

/** 테스트 모드 저장 칸 (리허설 데이터. 모드 분리 전부터 쓰던 칸이라 기존 데이터는 테스트로 남는다) */
export const STORAGE_KEY = 'codyssey-voyage-v1';
/** 실제 행사 저장 칸. 테스트 칸과 서로 건드리지 않는다 */
export const REAL_KEY = 'codyssey-voyage-real-v1';
/** 지금 모드 표시: 'real'이면 실제, 없으면 테스트 */
export const MODE_KEY = 'codyssey-voyage-mode';
/**
 * 되돌리기 스냅샷 최대 개수. 스냅샷마다 문제 목록·로그를 통째로 들고 있어 100개면 저장 한 번에 수 MB를 쓴다.
 * 행사 중 되돌리기는 최근 몇 번이면 충분하므로 30개
 */
const HISTORY_LIMIT = 30;

/** localStorage와 같은 최소 인터페이스 (테스트에서 메모리 저장소로 교체) */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface Saved {
  state: AppState;
  /** 각 commit 직전 상태. 마지막 원소가 가장 최근 */
  history: AppState[];
}

/** 지금 모드가 실제인지 */
export const isReal = (storage: KeyValueStorage): boolean => storage.getItem(MODE_KEY) === 'real';

/** 지금 모드의 저장 칸 (진행자·스크린 창이 같은 칸을 읽도록) */
export const activeKey = (storage: KeyValueStorage): string => (isReal(storage) ? REAL_KEY : STORAGE_KEY);

const timeNow = () => new Date().toTimeString().slice(0, 8);

export class Store {
  private listeners: ((s: AppState) => void)[] = [];
  /** 마지막 저장이 실패했는지 (용량 초과 등). 진행자 창에서 경고 */
  saveFailed = false;
  /** 되돌리기 기록의 JSON. 기록이 바뀔 때만 다시 만든다 (점수 입력처럼 잦은 set마다 기록 전체를 직렬화하지 않도록) */
  private historyJson: string | null = null;

  constructor(
    private storage: KeyValueStorage,
    public state: AppState,
    private history: AppState[] = [],
    /** 저장 칸 (테스트 STORAGE_KEY / 실제 REAL_KEY) */
    private key: string = STORAGE_KEY,
  ) {
    this.save();
  }

  /** 저장된 상태가 있으면 이어서 시작 (L-02). 없거나 깨졌으면 null */
  static restore(storage: KeyValueStorage, key: string = STORAGE_KEY): Store | null {
    const raw = storage.getItem(key);
    if (!raw) return null;
    try {
      const saved = JSON.parse(raw) as Saved;
      return new Store(storage, normalizeState(saved.state), saved.history.map(normalizeState), key);
    } catch {
      // 깨진 저장본은 지우지 않고 따로 보관한다. 호출한 쪽이 새 상태로 덮어써도 나중에 원본을 살펴볼 수 있도록
      try {
        storage.setItem(`${key}-corrupt-${Date.now()}`, raw);
      } catch {
        // 용량이 모자라 보관하지 못해도 시작은 해야 한다
      }
      return null;
    }
  }

  get totalOk(): boolean {
    return ledgerTotal(this.state.ledger) === TOTAL_COINS;
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  /** 로그에 남고 되돌릴 수 있는 변경 (점수 확정, 이벤트, 직접 수정 등) */
  commit(text: string, fn: (s: AppState) => AppState, delta: Delta = {}): void {
    this.history = [...this.history, this.state].slice(-HISTORY_LIMIT);
    this.historyJson = null;
    const next = fn(this.state);
    this.apply({
      ...next,
      log: [...next.log, { time: timeNow(), phase: next.phase, text, delta }],
      lastDelta: Object.keys(delta).length > 0 ? delta : next.lastDelta,
    });
  }

  /** 로그·되돌리기 없이 저장만 하는 변경 (입력 중 점수, 타이머, 설정 등) */
  set(fn: (s: AppState) => AppState): void {
    this.apply(fn(this.state));
  }

  /** 가장 최근 commit을 되돌린다. 되돌린 사실은 로그에 남긴다 */
  undo(): boolean {
    const prev = this.history.at(-1);
    if (!prev) return false;
    const undone = this.state.log.at(-1);
    this.history = this.history.slice(0, -1);
    this.historyJson = null;
    this.apply({
      ...prev,
      log: [...prev.log, { time: timeNow(), phase: this.state.phase, text: `되돌리기: ${undone?.text ?? ''}`, delta: {} }],
    });
    return true;
  }

  /** 백업 불러오기·초기화: 상태를 통째로 바꾸고 되돌리기 기록은 비운다 */
  replace(state: AppState): void {
    this.history = [];
    this.historyJson = null;
    this.apply(state);
  }

  subscribe(fn: (s: AppState) => void): void {
    this.listeners.push(fn);
  }

  private apply(next: AppState): void {
    this.state = next;
    this.save();
    for (const fn of this.listeners) fn(next);
  }

  private save(): void {
    try {
      // { state, history } 형식 그대로. 기록 부분은 캐시한 문자열을 이어 붙인다
      this.historyJson ??= JSON.stringify(this.history);
      this.storage.setItem(this.key, `{"state":${JSON.stringify(this.state)},"history":${this.historyJson}}`);
      this.saveFailed = false;
    } catch {
      this.saveFailed = true;
    }
  }
}
