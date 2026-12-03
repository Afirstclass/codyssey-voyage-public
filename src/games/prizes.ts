// 상품 풀과 상품 공개 (D70). 순수 함수만 (진행자 창·스크린 공용)
import type { TeamId } from '../engine/payout';

/** 기본 상품 풀 (행사 확정 표). 설정 탭에서 시트 표를 그대로 붙여 넣어 바꾼다 */
export const DEFAULT_PRIZE_TABLE = [
  '순위\t머플러\t담요\t핸드크림\t금화 초콜릿\t핫팩\t핫초코',
  '1등\tO\t-\t-\tO\tO\tO',
  ...[2, 3, 4].map((r) => `${r}등\t-\tO\t-\tO\tO\tO`),
  ...[5, 6, 7, 8, 9, 10].map((r) => `${r}등\t-\t-\tO\tO\tO\tO`),
  ...[11, 12, 13, 14].map((r) => `${r}등\t-\t-\t-\tO\tO\tO`),
].join('\n');

/** items: 상품 이름(표 첫 줄), ranks[i]: (i+1)등이 받는 상품들 */
export interface PrizeTable {
  items: string[];
  ranks: string[][];
}

/**
 * 시트에서 복사한 표 → 상품 풀. 칸은 탭(없으면 |)으로 나눈다.
 * 첫 줄 = 첫 칸(순위) 뒤로 상품 이름, 다음 줄부터 순위마다 O(받음)·그 밖(안 받음)
 */
export function parsePrizeTable(text: string): PrizeTable {
  const rows = text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => (l.includes('\t') ? l.split('\t') : l.split('|')).map((c) => c.trim()));
  if (rows.length === 0) return { items: [], ranks: [] };
  const items = rows[0].slice(1);
  const ranks = rows.slice(1).map((r) => items.filter((_, i) => /^o$/i.test(r[i + 1] ?? '')));
  return { items, ranks };
}

/** 표의 모든 순위가 받는 상품 (공개 끝에 '모든 배에게' 한 번만 보여 준다) */
export function commonItems(t: PrizeTable): string[] {
  if (t.ranks.length === 0) return [];
  return t.items.filter((it) => t.ranks.every((r) => r.includes(it)));
}

/** 그 순위만의 특별 상품 (공통 상품 제외). 표에 없는 순위는 없음 */
export function specialItems(t: PrizeTable, rank: number): string[] {
  const common = commonItems(t);
  return (t.ranks[rank - 1] ?? []).filter((it) => !common.includes(it));
}

/** 공개 순서: 꼴찌 순위부터 1위까지. 공동 순위 팀은 한 묶음으로 함께 공개 (둘 다 그 순위 상품) */
export function prizeGroups(rows: { id: TeamId; rank: number }[]): { rank: number; teamIds: TeamId[] }[] {
  const ranks = [...new Set(rows.map((r) => r.rank))].sort((a, b) => b - a);
  return ranks.map((rank) => ({ rank, teamIds: rows.filter((r) => r.rank === rank).map((r) => r.id) }));
}

/** 카드가 뒤집히기 전 두구두구 시간(ms): 4위 이하 1초, 3·2등 2초, 1등 3.5초(끝 0.5초는 정적) */
export const drumMs = (rank: number): number => (rank === 1 ? 3500 : rank <= 3 ? 2000 : 1000);

/** 상품 사진 (public/assets/prizes, 출처는 그 폴더 SOURCES.md). 이름에 낱말이 들어 있으면 그 사진 */
const IMAGES: [string, string][] = [
  ['머플러', 'muffler.jpg'],
  ['담요', 'blanket.jpg'],
  ['핸드크림', 'handcream.jpg'],
  ['초콜릿', 'chocolate.jpg'],
  ['핫팩', 'hotpack.jpg'],
  ['핫초코', 'hotchoco.jpg'],
];
export function prizeImage(name: string): string | null {
  const hit = IMAGES.find(([k]) => name.includes(k));
  return hit ? `assets/prizes/${hit[1]}` : null;
}
