// 행사 전 점검: 문제 사진·노래·BGM 파일이 실제로 있는지 확인한다 (진행자 창 설정 단계에서 버튼으로)
import { BGM_TRACKS } from '../audio/bgm';
import type { AppState } from '../state/types';

/** 점검할 파일 경로: 등록한 확대 사진·노래 음원, BGM 7곡 (중복 제거) */
export function preflightPaths(s: AppState): string[] {
  return [...new Set([...s.questions.zoom.map((q) => q.image), ...s.questions.song.flatMap((q) => (q.image ? [q.audio, q.image] : [q.audio])), ...BGM_TRACKS.map((t) => `assets/bgm/${t}.mp3`)])];
}

/**
 * 없는 파일 목록. 미리보기 서버는 없는 경로에도 index.html(200)을 돌려주므로
 * 응답 형식이 HTML이면 없는 파일로 본다 (audio.ts의 detectSfxFiles와 같은 방식)
 */
export async function missingFiles(paths: string[]): Promise<string[]> {
  const found = await Promise.all(
    paths.map(async (p) => {
      try {
        const res = await fetch(p, { method: 'HEAD' });
        return res.ok && !res.headers.get('content-type')?.includes('text/html');
      } catch {
        return false;
      }
    }),
  );
  return paths.filter((_, i) => !found[i]);
}
