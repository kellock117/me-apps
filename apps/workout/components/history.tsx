'use client';

/**
 * "이전 운동 기록" 탭(보기 전용). 지금은 러닝 목록만 있다(#135). 근력·필터·상세는 #136.
 */
import { dur, hm, weekday } from '@/lib/calc';
import { distanceText, paceText, type RunRow } from '@/lib/runs';
import { TopBar, type Tab } from './top-bar';

export default function History({ runs, tab, onTab, onHelp }: { runs: RunRow[]; tab: Tab; onTab: (t: Tab) => void; onHelp: () => void }) {
  return (
    <div className="wrap">
      <TopBar tab={tab} onTab={onTab} onHelp={onHelp} />
      <div className="log">
        {runs.length === 0 ? (
          <p className="lead">아직 러닝 기록이 없어요. "운동 기록하기"의 달리기에서 가져올 수 있어요.</p>
        ) : (
          <ul className="runs" aria-label="러닝 기록">
            {runs.map((r) => (
              <li key={r.id} className="head">
                <div className="h1">
                  <b>러닝 · {distanceText(r.distanceKm)}</b>
                  <span className="tot">
                    {r.date.replaceAll('-', '.')} ({weekday(r.startedAt)}) {hm(r.startedAt)}
                  </span>
                </div>
                <span className="small">
                  {dur(r.durationSec * 1000)} · 페이스 {paceText(r.paceSec)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
