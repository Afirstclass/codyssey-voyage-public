import { describe, expect, test } from 'vitest';
import { boardRows, toggleZoomMark, zoomScores, zoomStages, ZOOM_POINTS } from '../../src/games/logic';
import { parseQuestions, formatQuestions } from '../../src/state/questions';

describe('확대 사진 단계', () => {
  test('배점은 어려움 3 · 보통 2 · 쉬움 1', () => {
    expect(ZOOM_POINTS).toEqual([3, 2, 1]);
  });

  test('보통·쉬움을 안 정했으면 어려움 위치에서 배율만 줄여 자동으로 채운다', () => {
    const [hard, mid, easy] = zoomStages({ image: 'a', answer: 'A', focus: { x: 0.2, y: 0.8, scale: 6 } });
    expect(hard).toEqual({ x: 0.2, y: 0.8, scale: 6 });
    expect([mid.x, mid.y, easy.x, easy.y]).toEqual([0.2, 0.8, 0.2, 0.8]);
    expect(mid.scale).toBeLessThan(6);
    expect(easy.scale).toBeLessThan(mid.scale);
    expect(easy.scale).toBeGreaterThanOrEqual(1);
  });

  test('직접 정한 단계는 그대로 쓴다', () => {
    const f2 = { x: 0.1, y: 0.1, scale: 2 };
    expect(zoomStages({ image: 'a', answer: 'A', focus2: f2 })[1]).toEqual(f2);
  });

  test('맞힌 단계의 점수를 받고, 다시 누르면 해제', () => {
    let m = toggleZoomMark({}, 0, 1, 0); // 1번 문제 어려움에서 1팀
    m = toggleZoomMark(m, 0, 2, 2); // 쉬움에서 2팀
    m = toggleZoomMark(m, 1, 1, 1); // 2번 문제 보통에서 1팀
    expect(zoomScores(m, [1, 2, 3])).toEqual({ 1: 5, 2: 1, 3: 0 });
    m = toggleZoomMark(m, 0, 1, 2); // 이미 맞힌 팀을 누르면 해제 (잘못 누른 것 바로잡기)
    expect(zoomScores(m, [1, 2, 3])).toEqual({ 1: 2, 2: 1, 3: 0 });
  });

  test('문제 편집 텍스트: 단계별 위치 세 칸 왕복', () => {
    const zoom = [{ image: 'a.png', answer: 'A', focus: { x: 0.5, y: 0.25, scale: 6 }, focus2: { x: 0.4, y: 0.3, scale: 3 }, focus3: { x: 0.5, y: 0.5, scale: 1.5 } }];
    expect(parseQuestions('zoom', formatQuestions('zoom', zoom))).toEqual(zoom);
  });
});

describe('대시보드 순위', () => {
  test('점수 높은 순, 동점은 같은 순위', () => {
    expect(boardRows({ 1: 3, 2: 7, 3: 3, 4: 0 }, [1, 2, 3, 4])).toEqual([
      { id: 2, score: 7, rank: 1 },
      { id: 1, score: 3, rank: 2 },
      { id: 3, score: 3, rank: 2 },
      { id: 4, score: 0, rank: 4 },
    ]);
  });
});
