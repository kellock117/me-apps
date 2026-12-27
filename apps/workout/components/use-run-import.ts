'use client';

/**
 * 달리기 가져오기의 상태와 동작(#135). 화면은 run-import.tsx.
 * AppShell에서 들고 있어서 가져오는 중에 다른 탭을 다녀와도 진행 상황이 남는다.
 * zip은 기기에서 읽고, 달리기만 한 건씩 서버로 보낸다. 파일 전체를 읽은 뒤에 저장을 시작해서
 * 잘못된 파일이면 아무것도 저장되지 않는다.
 */
import { useCallback, useState } from 'react';
import { importRun, refreshRuns } from '@/app/(main)/actions';
import { ExportError, readHealthExport } from '@/lib/health-export';
import { MAX_RUN_BYTES, overlapping, type RunInput } from '@/lib/runs';

export interface ImportDone {
  added: number;
  skipped: number;
  /** 수기 기록을 덮은 수 */
  replaced: number;
  /** 저장하지 못한 기록의 시작 시각 */
  failed: number[];
  /** 시간이 겹치는 기록(이중 기록 의심)의 시작 시각 */
  overlaps: number[];
  total: number;
}

export type ImportState =
  | { step: 'idle' }
  | { step: 'reading'; percent: number }
  | { step: 'saving'; done: number; total: number }
  | { step: 'done'; result: ImportDone }
  | { step: 'error'; message: string };

export function useRunImport() {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ImportState>({ step: 'idle' });
  const busy = state.step === 'reading' || state.step === 'saving';

  const start = useCallback(async (file: File) => {
    let runs: RunInput[];
    try {
      setState({ step: 'reading', percent: 0 });
      let shown = 0;
      runs = await readHealthExport(file, (r) => {
        // 조각마다 다시 그리지 않고 퍼센트가 바뀔 때만 알린다
        const percent = Math.floor(r * 100);
        if (percent !== shown) setState({ step: 'reading', percent: (shown = percent) });
      });
    } catch (e) {
      setState({ step: 'error', message: e instanceof ExportError ? e.message : '파일을 읽지 못했어요' });
      return;
    }

    const result: ImportDone = { added: 0, skipped: 0, replaced: 0, failed: [], overlaps: overlapping(runs), total: runs.length };
    try {
      for (const [i, { startedAt, durationSec, distanceKm, details }] of runs.entries()) {
        setState({ step: 'saving', done: i, total: runs.length });
        const payload = { startedAt, durationSec, distanceKm, details };
        if (new TextEncoder().encode(JSON.stringify(payload)).length > MAX_RUN_BYTES) {
          result.failed.push(startedAt);
          continue;
        }
        const res = await importRun(payload);
        if (res.ok) result[res.result]++;
        else result.failed.push(startedAt);
      }
      await refreshRuns();
    } catch {
      setState({ step: 'error', message: '저장하다가 연결이 끊겼어요. 같은 파일을 다시 올리면 이어서 넣어요' });
      return;
    }
    setState({ step: 'done', result });
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setState((s) => (s.step === 'done' || s.step === 'error' ? { step: 'idle' } : s));
  }, []);

  return { open, setOpen, state, busy, start, close };
}
