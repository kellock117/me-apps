'use client';

/**
 * 달리기 가져오기 화면(#135): export.zip 고르기 → 진행 상황 → 결과. 상태는 use-run-import.
 */
import { hm, workoutDate } from '@/lib/calc';
import type { useRunImport } from './use-run-import';

const when = (t: number) => `${workoutDate(t).replaceAll('-', '.')} ${hm(t)}`;

export default function RunImport({ run }: { run: ReturnType<typeof useRunImport> }) {
  const { state, busy, start, close } = run;
  return (
    <div className="log">
      <p className="lead">iPhone 건강 앱 → 프로필 → "모든 건강 데이터 내보내기"로 만든 export.zip을 골라 주세요.</p>
      <label className="small" htmlFor="health-export">
        내보내기 파일 (export.zip)
      </label>
      <input
        id="health-export"
        className="file"
        type="file"
        accept=".zip,application/zip"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // 같은 파일을 다시 고를 수 있게
          if (file) void start(file);
        }}
      />
      <div role="status">
        {state.step === 'reading' && <div className="msg">파일을 읽는 중… {state.percent}%</div>}
        {state.step === 'saving' && (
          <div className="msg">
            저장하는 중… {state.done} / {state.total}
          </div>
        )}
        {state.step === 'done' && (
          <div className="msg ok">
            {state.result.total === 0
              ? '파일에 달리기 기록이 없어요.'
              : `새로 넣음 ${state.result.added}건 · 건너뜀 ${state.result.skipped}건 · 수기 기록 덮음 ${state.result.replaced}건${state.result.failed.length ? ` · 실패 ${state.result.failed.length}건` : ''}`}
          </div>
        )}
      </div>
      {busy && <p className="small">끝날 때까지 이 화면을 닫지 마세요.</p>}
      {state.step === 'error' && (
        <div className="msg err" role="alert">
          {state.message}
        </div>
      )}
      {state.step === 'done' && state.result.failed.length > 0 && (
        <div className="flag">
          <b>저장하지 못한 기록</b>
          {state.result.failed.map((t) => (
            <div key={t}>{when(t)}</div>
          ))}
        </div>
      )}
      {state.step === 'done' && state.result.overlaps.length > 0 && (
        <div className="flag">
          <b>시간이 겹치는 기록 (이중 기록일 수 있어요)</b>
          {state.result.overlaps.map((t) => (
            <div key={t}>{when(t)}</div>
          ))}
        </div>
      )}
      <button type="button" className="btn" disabled={busy} onClick={close}>
        돌아가기
      </button>
    </div>
  );
}
