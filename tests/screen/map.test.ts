import { expect, test } from 'vitest';
import { ISLANDS, mapLeg } from '../../src/screen/voyageMap';

test('지도 구간: 항해 1~4는 섬에서 다음 섬으로, 귀향은 마지막 섬에서 이타카로, 나머지는 지도 없음', () => {
  expect(ISLANDS.map((x) => x.name)).toEqual(['트로이', '키클롭스 섬', '키르케 섬', '세이렌 바위', '스킬라·카리브디스', '이타카']);
  expect(mapLeg('voyage1')).toEqual([0, 1]);
  expect(mapLeg('voyage4')).toEqual([3, 4]);
  expect(mapLeg('arrival')).toEqual([4, 5]);
  expect(mapLeg('event1')).toBeNull();
  expect(mapLeg('boarding')).toBeNull();
});
