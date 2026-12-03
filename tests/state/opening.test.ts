import { expect, test } from 'vitest';
import { OPENING_CUTS, openingCut, skipOpening } from '../../src/state/opening';

test('오프닝: 시간이 지나도 저절로 넘어가지 않는다 (진행자가 설명할 시간)', () => {
  const o = { cut: 0, at: 1000 };
  expect(openingCut(o)).toBe(0);
  expect(openingCut(null)).toBe(OPENING_CUTS);
});

test('Space로 넘기기: 한 컷씩 넘어가고, 마지막 컷 다음은 끝(OPENING_CUTS)', () => {
  let o = { cut: 0, at: 0 };
  o = skipOpening(o, 10);
  expect(openingCut(o)).toBe(1);
  for (let k = 1; k < OPENING_CUTS; k++) o = skipOpening(o, 20 + k);
  expect(openingCut(o)).toBe(OPENING_CUTS);
  expect(openingCut(skipOpening(o, 40))).toBe(OPENING_CUTS);
});
