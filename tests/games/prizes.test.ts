import { describe, expect, test } from 'vitest';
import { commonItems, DEFAULT_PRIZE_TABLE, drumMs, parsePrizeTable, prizeGroups, prizeImage, specialItems } from '../../src/games/prizes';

describe('상품 풀 표 (D70)', () => {
  test('시트에서 복사한 탭 구분 표: 첫 줄은 상품명, 다음 줄부터 순위별 O/-', () => {
    const t = parsePrizeTable('순위\t머플러\t담요\t초콜릿\n1등\tO\t-\tO\n2등\t-\tO\tO\n3등\t-\t-\to\n');
    expect(t.items).toEqual(['머플러', '담요', '초콜릿']);
    expect(t.ranks).toEqual([['머플러', '초콜릿'], ['담요', '초콜릿'], ['초콜릿']]);
  });

  test('모든 순위가 받는 상품은 공통, 나머지가 그 순위의 특별 상품', () => {
    const t = parsePrizeTable(DEFAULT_PRIZE_TABLE);
    expect(t.ranks).toHaveLength(14);
    expect(commonItems(t)).toEqual(['금화 초콜릿', '핫팩', '핫초코']);
    expect(specialItems(t, 1)).toEqual(['머플러']);
    expect(specialItems(t, 4)).toEqual(['담요']);
    expect(specialItems(t, 10)).toEqual(['핸드크림']);
    expect(specialItems(t, 11)).toEqual([]);
    // 표에 없는 순위도 특별 상품 없음
    expect(specialItems(t, 20)).toEqual([]);
  });

  test('빈 표는 상품 없음', () => {
    expect(parsePrizeTable('')).toEqual({ items: [], ranks: [] });
    expect(commonItems(parsePrizeTable(''))).toEqual([]);
  });

  test('공개 순서: 꼴찌 순위부터 1위까지, 공동 순위는 함께', () => {
    const rows = [
      { id: 3, rank: 1 },
      { id: 5, rank: 1 },
      { id: 1, rank: 3 },
      { id: 2, rank: 4 },
    ];
    expect(prizeGroups(rows)).toEqual([
      { rank: 4, teamIds: [2] },
      { rank: 3, teamIds: [1] },
      { rank: 1, teamIds: [3, 5] },
    ]);
  });

  test('두구두구 길이: 4위 이하 짧게, 3·2등 길게, 1등 가장 길게', () => {
    expect(drumMs(5)).toBe(1000);
    expect(drumMs(3)).toBe(2000);
    expect(drumMs(2)).toBe(2000);
    expect(drumMs(1)).toBe(3500);
  });

  test('상품 사진: 이름으로 찾고 없으면 null', () => {
    expect(prizeImage('머플러')).toBe('assets/prizes/muffler.jpg');
    expect(prizeImage('금화 초콜릿')).toBe('assets/prizes/chocolate.jpg');
    expect(prizeImage('에어팟')).toBeNull();
  });
});
