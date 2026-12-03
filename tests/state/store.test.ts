import { describe, expect, test } from 'vitest';
import { adjustCoins } from '../../src/engine/ledger';
import { parseBackup, toBackupJson } from '../../src/state/backup';
import { createInitialState } from '../../src/state/initial';
import { activeKey, MODE_KEY, REAL_KEY, STORAGE_KEY, Store, type KeyValueStorage } from '../../src/state/store';

/** localStorage 대용 메모리 저장소 */
function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('Store', () => {
  test('commit: 상태 변경 + 로그 기록 + 즉시 저장', () => {
    const storage = memoryStorage();
    const store = new Store(storage, createInitialState());
    store.commit('팀1 +5 (사유: 테스트)', (s) => ({ ...s, ledger: adjustCoins(s.ledger, 1, 5) }), { 1: 5 });
    expect(store.state.ledger.coins[1]).toBe(5);
    expect(store.state.log.at(-1)).toMatchObject({ text: '팀1 +5 (사유: 테스트)', delta: { 1: 5 }, phase: 'setup' });
    expect(storage.data.has(STORAGE_KEY)).toBe(true);
  });

  test('새로고침 후 복구: 저장소에서 같은 상태와 되돌리기 기록을 불러온다', () => {
    const storage = memoryStorage();
    const a = new Store(storage, createInitialState());
    a.commit('팀1 +5', (s) => ({ ...s, ledger: adjustCoins(s.ledger, 1, 5) }));
    const b = Store.restore(storage)!;
    expect(b.state).toEqual(a.state);
    expect(b.undo()).toBe(true);
    expect(b.state.ledger.coins[1]).toBe(0);
  });

  test('모드 분리: 실제 모드는 다른 칸에 저장하고 테스트 칸을 건드리지 않는다', () => {
    const storage = memoryStorage();
    expect(activeKey(storage)).toBe(STORAGE_KEY); // 모드 표시가 없으면 테스트(기존 칸)
    const test = new Store(storage, createInitialState());
    test.commit('테스트 +5', (s) => ({ ...s, ledger: adjustCoins(s.ledger, 1, 5) }));
    const testRaw = storage.data.get(STORAGE_KEY);

    storage.setItem(MODE_KEY, 'real');
    expect(activeKey(storage)).toBe(REAL_KEY);
    expect(Store.restore(storage, REAL_KEY)).toBeNull(); // 실제 칸은 비어 있음
    const real = new Store(storage, createInitialState(), [], REAL_KEY);
    real.commit('실제 +3', (s) => ({ ...s, ledger: adjustCoins(s.ledger, 2, 3) }));

    expect(storage.data.get(STORAGE_KEY)).toBe(testRaw);
    expect(Store.restore(storage, REAL_KEY)!.state.ledger.coins[2]).toBe(3);
    expect(Store.restore(storage)!.state.ledger.coins[1]).toBe(5);
  });

  test('저장된 상태가 없으면 restore는 null', () => {
    expect(Store.restore(memoryStorage())).toBeNull();
  });

  test('undo: 최근 항목부터 되돌리고, 되돌린 사실을 로그에 남긴다', () => {
    const store = new Store(memoryStorage(), createInitialState());
    store.commit('A', (s) => ({ ...s, ledger: adjustCoins(s.ledger, 1, 5) }));
    store.commit('B', (s) => ({ ...s, ledger: adjustCoins(s.ledger, 2, 3) }));
    store.undo();
    expect(store.state.ledger.coins[2]).toBe(0);
    expect(store.state.ledger.coins[1]).toBe(5);
    expect(store.state.log.map((l) => l.text)).toEqual(['A', '되돌리기: B']);
    store.undo();
    expect(store.state.ledger.coins[1]).toBe(0);
    expect(store.undo()).toBe(false);
  });

  test('set: 로그·되돌리기 없이 저장만 (입력 중 점수 등)', () => {
    const store = new Store(memoryStorage(), createInitialState());
    store.set((s) => ({ ...s, phase: 'boarding' }));
    expect(store.state.phase).toBe('boarding');
    expect(store.state.log).toHaveLength(0);
    expect(store.undo()).toBe(false);
  });

  test('구독자는 변경마다 새 상태를 받는다', () => {
    const store = new Store(memoryStorage(), createInitialState());
    const seen: string[] = [];
    store.subscribe((s) => seen.push(s.phase));
    store.set((s) => ({ ...s, phase: 'boarding' }));
    store.commit('출항', (s) => ({ ...s, phase: 'departure' }));
    expect(seen).toEqual(['boarding', 'departure']);
  });

  test('총량 240이 어긋나면 totalOk가 false (C-01 경고용)', () => {
    const store = new Store(memoryStorage(), createInitialState());
    expect(store.totalOk).toBe(true);
    store.set((s) => ({ ...s, ledger: { ...s.ledger, reserve: 99 } }));
    expect(store.totalOk).toBe(false);
  });
});

describe('backup', () => {
  test('내보낸 JSON을 다시 불러오면 같은 상태', () => {
    const s = createInitialState(8);
    expect(parseBackup(toBackupJson(s))).toEqual(s);
  });

  test('형식이 다르거나 총량이 어긋난 백업은 거부', () => {
    expect(() => parseBackup('not json')).toThrow();
    expect(() => parseBackup(JSON.stringify({ version: 2 }))).toThrow();
    const broken = createInitialState();
    broken.ledger.reserve = 0;
    expect(() => parseBackup(JSON.stringify(broken))).toThrow(/240/);
  });
});

describe('저장 안전성', () => {
  test('저장본이 깨졌으면 원본을 따로 보존하고 null (새 상태가 덮어써도 복구 가능)', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '{"state": 깨짐');
    expect(Store.restore(storage)).toBeNull();
    const kept = [...storage.data.entries()].find(([k]) => k.startsWith(`${STORAGE_KEY}-corrupt-`));
    expect(kept?.[1]).toBe('{"state": 깨짐');
  });

  test('되돌리기 기록은 최근 30개까지', () => {
    const store = new Store(memoryStorage(), createInitialState());
    for (let i = 0; i < 40; i++) store.commit(`조작 ${i}`, (s) => s);
    let n = 0;
    while (store.undo()) n++;
    expect(n).toBe(30);
  });

  test('set(입력 중 저장) 뒤에 새로고침해도 되돌리기 기록이 그대로', () => {
    const storage = memoryStorage();
    const a = new Store(storage, createInitialState());
    a.commit('팀1 +5', (s) => ({ ...s, ledger: adjustCoins(s.ledger, 1, 5) }));
    a.set((s) => ({ ...s, settings: { ...s.settings, bgmVolume: 0.2 } }));
    const b = Store.restore(storage)!;
    expect(b.state.settings.bgmVolume).toBe(0.2);
    expect(b.undo()).toBe(true);
    expect(b.state.ledger.coins[1]).toBe(0);
  });
});
