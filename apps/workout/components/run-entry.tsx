'use client';

/**
 * 달리기 남기기: 가져오기 / 수기 입력 고르기(#137). 가져오는 중이거나 결과가 있으면 가져오기 화면으로 바로 간다.
 */
import { useState } from 'react';
import RunImport from './run-import';
import RunManual from './run-manual';
import type { useRunImport } from './use-run-import';

export default function RunEntry({ run }: { run: ReturnType<typeof useRunImport> }) {
  const [mode, setMode] = useState<'import' | 'manual' | null>(null);
  if (mode === 'import' || run.state.step !== 'idle') return <RunImport run={run} />;
  if (mode === 'manual') return <RunManual onBack={() => setMode(null)} onClose={run.close} />;
  return (
    <div className="log">
      <p className="lead">달리기 기록을 어떻게 남길까요?</p>
      <div className="parts">
        <button type="button" className="part" onClick={() => setMode('import')}>
          <b>가져오기</b>
          <small>건강 앱 내보내기(export.zip)</small>
        </button>
        <button type="button" className="part" onClick={() => setMode('manual')}>
          <b>수기 입력</b>
          <small>날짜 · 시작 시각 · 거리 · 시간</small>
        </button>
      </div>
      <button type="button" className="btn" onClick={run.close}>
        돌아가기
      </button>
    </div>
  );
}
