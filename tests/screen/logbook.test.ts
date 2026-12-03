import { describe, expect, test } from 'vitest';
import { startGame } from '../../src/games/logic';
import { createInitialState } from '../../src/state/initial';
import { logbookHtml } from '../../src/screen/gameViews';
import { cutsceneLength } from '../../src/screen/cutscene';
import { CUTSCENES } from '../../src/screen/cutscene';
import { MAP_MS } from '../../src/screen/voyageMap';
import { DEPART_MS } from '../../src/screen/departureScene';

describe('항해 일지 (모든 장면에서 켜고 끄기)', () => {
  test('꺼져 있으면 어느 장면이든 그리지 않는다', () => {
    const s = createInitialState();
    s.phase = 'voyage1';
    s.live.game = { ...startGame('voyage1'), step: 'question' };
    expect(logbookHtml(s)).toBe('');
  });

  test('게임 진행 중(확정 전)에는 그 게임 점수', () => {
    const s = createInitialState(3);
    s.phase = 'voyage2';
    s.live.logbook = true;
    s.live.game = { ...startGame('voyage2'), step: 'pick', teamId: 1 };
    s.games.voyage2.scores = { 2: 5 };
    const html = logbookHtml(s);
    expect(html).toContain('맞힌 개수');
    expect(html).toMatch(/data-team="2"[\s\S]*class="score">5</);
  });

  test('게임이 아닌 장면(이벤트·OX·정비)에서는 전체 금화 순위', () => {
    const s = createInitialState(3);
    s.live.logbook = true;
    s.ledger.coins[3] = 7;
    for (const phase of ['event2', 'voyage4', 'maintenance'] as const) {
      s.phase = phase;
      s.live.game = phase === 'voyage4' ? { ...startGame('voyage4'), step: 'question' } : null;
      const html = logbookHtml(s);
      expect(html).toContain('전체 드라크마');
      // 금화가 많은 3번 팀이 맨 위
      expect(html.indexOf('data-team="3"')).toBeLessThan(html.indexOf('data-team="1"'));
    }
  });

  test('결과를 확정한 게임 단계에서는 금화 순위로 바뀐다', () => {
    const s = createInitialState(3);
    s.phase = 'voyage1';
    s.live.logbook = true;
    s.live.game = { ...startGame('voyage1'), step: 'done' };
    s.games.voyage1.confirmed = true;
    expect(logbookHtml(s)).toContain('전체 드라크마');
  });

  test('금화 순위는 넘겨받은 상태(연출 중 붙잡아 둔 순위판)로 그린다', () => {
    const s = createInitialState(3);
    s.phase = 'event3';
    s.live.logbook = true;
    s.ledger.coins[2] = 9;
    const frozen = createInitialState(3);
    frozen.ledger.coins[1] = 4;
    const html = logbookHtml(s, frozen);
    expect(html.indexOf('data-team="1"')).toBeLessThan(html.indexOf('data-team="2"'));
  });

  test('해체한 팀은 빠진다', () => {
    const s = createInitialState(3);
    s.phase = 'event2';
    s.live.logbook = true;
    s.teams[2].active = false;
    expect(logbookHtml(s)).not.toContain('data-team="3"');
  });
});

describe('단계 연출 길이 (첫 Space는 연출만 끝냄)', () => {
  test('출항은 소라고동 장면, 항해는 지도 + 명화 컷신', () => {
    expect(cutsceneLength('departure')).toBe(DEPART_MS);
    expect(cutsceneLength('voyage1')).toBe(MAP_MS + CUTSCENES.voyage1!.ms);
  });

  test('연출이 없는 단계는 0', () => {
    expect(cutsceneLength('event1')).toBe(0);
    expect(cutsceneLength('maintenance')).toBe(0);
  });
});
