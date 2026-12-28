'use client';

/**
 * "이전 운동 기록" 탭(보기 전용, #136): 러닝·근력을 합친 목록, 필터, 상세.
 * 상세는 새 라우트가 아니라 이 탭 안에서 바꿔 그린다(라우트를 옮기면 진행 중인 운동·타이머 상태가 사라진다).
 */
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { dur, hm } from '@/lib/calc';
import { PART_LABEL } from '@/lib/exercises';
import {
  calorie,
  dateText,
  entryId,
  filterHistory,
  mergeHistory,
  summarizeStrength,
  type Entry,
  type Filter,
  type StrengthRow,
} from '@/lib/history';
import { distanceText, paceText, type RunRow } from '@/lib/runs';
import { TopBar, type Tab } from './top-bar';

// 지도 코드(Leaflet)는 경로가 있는 상세를 열 때만 내려받는다
const RunMap = dynamic(() => import('./run-map'), { ssr: false, loading: () => <div className="map" /> });

const FILTERS: [Filter, string][] = [
  ['all', '전체'],
  ['run', '러닝'],
  ['upper', PART_LABEL.upper],
  ['lower', PART_LABEL.lower],
];

const secText = (sec: number | null): string => (sec === null ? '-' : dur(sec * 1000));
const whenText = (date: string, startedAt: number | null): string => `${dateText(date)}${startedAt === null ? '' : ` ${hm(startedAt)}`}`;

export default function History({
  runs,
  workouts,
  tab,
  onTab,
  onHelp,
}: {
  runs: RunRow[];
  workouts: StrengthRow[];
  tab: Tab;
  onTab: (t: Tab) => void;
  onHelp: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);

  const all = mergeHistory(runs, workouts);
  const open = all.find((e) => entryId(e) === openId);
  const shown = filterHistory(all, filter);

  const show = (id: string | null) => {
    setOpenId(id);
    window.scrollTo(0, 0);
  };

  if (open) {
    return (
      <div className="wrap">
        <TopBar tab={tab} onTab={onTab} onHelp={onHelp} />
        <div className="log">
          <button type="button" className="chip back" onClick={() => show(null)}>
            ← 목록으로
          </button>
          {open.kind === 'run' ? <RunDetail run={open.run} /> : <StrengthDetail workout={open.workout} />}
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <TopBar tab={tab} onTab={onTab} onHelp={onHelp}>
        <div className="tabs" role="group" aria-label="필터">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>
      </TopBar>
      <div className="log">
        {all.length === 0 ? (
          <p className="lead">아직 운동 기록이 없어요. "운동 기록하기"에서 남길 수 있어요.</p>
        ) : shown.length === 0 ? (
          <p className="lead">{FILTERS.find(([key]) => key === filter)![1]} 기록이 없어요.</p>
        ) : (
          <ul className="runs" aria-label="운동 기록">
            {shown.map((e) => (
              <li key={entryId(e)}>
                <button type="button" className="head entry" onClick={() => show(entryId(e))}>
                  <Line entry={e} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** 목록 한 줄 (button 안이라 span만 쓴다) */
function Line({ entry }: { entry: Entry }) {
  if (entry.kind === 'run') {
    const r = entry.run;
    return (
      <>
        <span className="h1">
          <b>러닝 · {distanceText(r.distanceKm)}</b>
          <span className="tot">{whenText(r.date, r.startedAt)}</span>
        </span>
        <span className="small">
          {secText(r.durationSec)} · 페이스 {paceText(r.paceSec)}
        </span>
      </>
    );
  }
  const w = entry.workout;
  const sm = summarizeStrength(w);
  return (
    <>
      <span className="h1">
        <b>{PART_LABEL[w.part]}</b>
        <span className="tot">{whenText(w.date, w.startedAt)}</span>
      </span>
      <span className="small">
        총 {secText(sm.totalSec)} · {sm.setCount}세트{w.finished ? '' : ' · 중간에 끝냄'}
      </span>
    </>
  );
}

function Tiles({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid4">
      {items.map(([k, v]) => (
        <div key={k} className="tile">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RunDetail({ run }: { run: RunRow }) {
  const kcal = calorie(run);
  return (
    <>
      <div className="head">
        <div className="h1">
          <b>러닝</b>
          <span className="tot">{dateText(run.date)}</span>
        </div>
      </div>
      <Tiles
        items={[
          ['시작 시각', hm(run.startedAt)],
          ['거리', distanceText(run.distanceKm)],
          ['시간', secText(run.durationSec)],
          ['페이스', paceText(run.paceSec)],
          [kcal.label, kcal.text],
          ...(run.elevationM === null ? [] : [['상승 고도', `${Math.round(run.elevationM)} m`] as [string, string]]),
        ]}
      />
      {run.hasRoute && <RunMap key={run.id} runId={run.id} />}
    </>
  );
}

function StrengthDetail({ workout }: { workout: StrengthRow }) {
  const sm = summarizeStrength(workout);
  return (
    <>
      <div className="head">
        <div className="h1">
          <b>{PART_LABEL[workout.part]}</b>
          <span className="tot">{whenText(workout.date, workout.startedAt)}</span>
        </div>
        {!workout.finished && <span className="small">중간에 끝냄</span>}
      </div>
      <Tiles
        items={[
          ['총 시간', secText(sm.totalSec)],
          ['휴식', secText(sm.restSec)],
          ['세트', String(sm.setCount)],
        ]}
      />
      <table className="tbl" aria-label="종목별 횟수">
        <tbody>
          {sm.exercises.map((e) => (
            <tr key={`${e.ord}-${e.name}`}>
              <td>{e.name}</td>
              <td>
                {e.reps.map((r) => r ?? '-').join(' · ')}
                {e.unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {workout.memo && (
        <div>
          <h2>메모</h2>
          <p className="msg memo">{workout.memo}</p>
        </div>
      )}
    </>
  );
}
