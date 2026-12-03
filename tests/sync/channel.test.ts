import { expect, test } from 'vitest';
import { createInitialState } from '../../src/state/initial';
import { openSync } from '../../src/sync/channel';

test('한 창에서 보낸 상태를 다른 창이 받는다', async () => {
  const host = openSync('test-sync');
  const screen = openSync('test-sync');
  const got = new Promise((resolve) => screen.onState(resolve));
  const s = createInitialState(7);
  host.publish(s);
  expect(await got).toEqual(s);
  host.close();
  screen.close();
});

test('스크린 창이 열리면 진행자 창에 최신 상태를 요청한다', async () => {
  const host = openSync('test-sync-2');
  const screen = openSync('test-sync-2');
  const s = createInitialState(9);
  host.onRequest(() => host.publish(s));
  const got = new Promise((resolve) => screen.onState(resolve));
  screen.request();
  expect(await got).toEqual(s);
  host.close();
  screen.close();
});
