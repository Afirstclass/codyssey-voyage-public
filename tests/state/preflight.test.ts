import { afterEach, expect, test, vi } from 'vitest';
import { missingFiles, preflightPaths } from '../../src/host/preflight';
import { createInitialState } from '../../src/state/initial';

afterEach(() => vi.unstubAllGlobals());

test('점검 대상: 확대 사진·노래·BGM 7곡, 같은 경로는 한 번만', () => {
  const s = createInitialState();
  s.questions.zoom = [{ image: 'assets/zoom/01.webp', answer: 'A' }, { image: 'assets/zoom/01.webp', answer: 'B' }];
  s.questions.song = [{ audio: 'assets/song/01.mp3', start: 0, highlight: 0, answer: 'C', image: 'assets/song/01.jpg' }];
  const paths = preflightPaths(s);
  expect(paths.slice(0, 3)).toEqual(['assets/zoom/01.webp', 'assets/song/01.mp3', 'assets/song/01.jpg']);
  expect(paths.filter((p) => p.startsWith('assets/bgm/'))).toHaveLength(7);
});

test('없는 파일: 404, HTML 응답(미리보기 서버의 대체 페이지), 요청 실패', async () => {
  const res = (ok: boolean, type: string) => ({ ok, headers: new Headers({ 'content-type': type }) });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (p: string) => {
      if (p === 'ok.mp3') return res(true, 'audio/mpeg');
      if (p === 'html.mp3') return res(true, 'text/html');
      if (p === '404.webp') return res(false, 'text/plain');
      throw new Error('network');
    }),
  );
  expect(await missingFiles(['ok.mp3', 'html.mp3', '404.webp', 'fail.jpg'])).toEqual(['html.mp3', '404.webp', 'fail.jpg']);
});
