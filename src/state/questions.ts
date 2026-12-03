// 문제 편집 탭의 텍스트 형식 ↔ 문제 데이터 변환. 한 줄 = 한 문제, 칸은 | 로 구분
import type { Questions } from './types';

export type QuestionKind = keyof Questions;

const cells = (line: string) => line.split('|').map((c) => c.trim());

function num(x: string | undefined, line: number): number {
  const n = Number(x);
  if (x === undefined || x === '' || !Number.isFinite(n)) throw new Error(`${line}번째 줄: 숫자가 필요한 칸에 "${x ?? ''}"`);
  return n;
}

function oxLine(c: string[], line: number) {
  const answer = c[0]?.toUpperCase();
  if ((answer !== 'O' && answer !== 'X') || !c[1]) throw new Error(`${line}번째 줄: "O | 문제 | 해설" 형식이어야 합니다`);
  return { text: c[1], answer: answer as 'O' | 'X', ...(c[2] ? { note: c[2] } : {}) };
}

/** 텍스트 → 문제 목록. 빈 줄은 무시하고, 틀린 줄은 줄 번호와 함께 오류 */
export function parseQuestions<K extends QuestionKind>(kind: K, text: string): Questions[K] {
  const lines = text.split(/\r?\n/).map((l, i) => ({ l: l.trim(), n: i + 1 })).filter((x) => x.l);
  const items = lines.map(({ l, n }) => {
    const c = cells(l);
    switch (kind) {
      case 'zoom': {
        if (!c[0] || !c[1]) throw new Error(`${n}번째 줄: "이미지 경로 | 정답" 형식이어야 합니다`);
        // 3~5번째 칸: 어려움·보통·쉬움 확대 위치 "x,y,배율" (비우면 자동)
        const point = (cell: string | undefined) => {
          if (!cell) return undefined;
          const [x, y, scale] = cell.split(',').map((v) => num(v.trim(), n));
          return { x, y, scale };
        };
        const [focus, focus2, focus3] = [point(c[2]), point(c[3]), point(c[4])];
        return { image: c[0], answer: c[1], ...(focus && { focus }), ...(focus2 && { focus2 }), ...(focus3 && { focus3 }) };
      }
      case 'song':
        if (!c[0] || !c[3]) throw new Error(`${n}번째 줄: "음원 경로 | 시작초 | 하이라이트초 | 곡명" 형식이어야 합니다`);
        // 5번째 칸(선택): 정답 공개 때 띄울 앨범 표지 등 이미지 (D69)
        return { audio: c[0], start: num(c[1], n), highlight: num(c[2], n), answer: c[3], ...(c[4] && { image: c[4] }) };
      case 'charades':
        // "분야 | 제시어". 분야 없이 쓴 줄은 '기타' (D54)
        return c.length > 1 && c[1] ? { category: c[0] || '기타', word: c[1] } : { category: '기타', word: c[0] };
      default:
        return oxLine(c, n);
    }
  });
  return items as Questions[K];
}

/** 문제 목록 → 편집용 텍스트 */
export function formatQuestions<K extends QuestionKind>(kind: K, list: Questions[K]): string {
  return (list as unknown[])
    .map((q) => {
      if (kind === 'charades') {
        const w = q as Questions['charades'][number];
        return `${w.category} | ${w.word}`;
      }
      if (kind === 'zoom') {
        const z = q as Questions['zoom'][number];
        const pt = (f?: { x: number; y: number; scale: number }) => (f ? `${f.x},${f.y},${f.scale}` : '');
        // 뒤쪽 빈 칸은 지운다 (위치를 안 정한 문제는 "경로 | 정답"만)
        const cells = [z.image, z.answer, pt(z.focus), pt(z.focus2), pt(z.focus3)];
        while (cells.length > 2 && !cells[cells.length - 1]) cells.pop();
        return cells.join(' | ');
      }
      if (kind === 'song') {
        const s = q as Questions['song'][number];
        return [s.audio, s.start, s.highlight, s.answer, ...(s.image ? [s.image] : [])].join(' | ');
      }
      const o = q as Questions['ox'][number];
      return [o.answer, o.text, ...(o.note ? [o.note] : [])].join(' | ');
    })
    .join('\n');
}
