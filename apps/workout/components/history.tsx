'use client';

/**
 * "이전 운동 기록" 탭(보기 전용, #136): 러닝·근력을 합친 목록, 필터, 달력(#138), 상세. 게스트도 본다(#140, 경로 지도는 없음).
 * 상세는 새 라우트가 아니라 이 탭 안에서 바꿔 그린다(라우트를 옮기면 진행 중인 운동·타이머 상태가 사라진다).
 */
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { dur, hm, workoutDate } from '@/lib/calc';
import { PART_LABEL } from '@/lib/exercises';
import {
  calorie,
  dateText,
  entryDate,
  entryId,
  filterHistory,
  mergeHistory,
  summarizeStrength,
  type Entry,
  type Filter,
  type StrengthRow,
} from '@/lib/history';
import { distanceText, paceText, type RunRow } from '@/lib/runs';
import HistoryCalendar from './history-calendar';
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
  guest = false,
}: {
  runs: RunRow[];
  workouts: StrengthRow[];
  tab: Tab;
  onTab: (t: Tab) => void;
  onHelp: () => void;
  guest?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  // 상세를 열었다 돌아와도 유지하도록 달력 상태는 여기 둔다
  const [calendar, setCalendar] = useState(false);
  const [month, setMonth] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ id: string } | null>(null);

  useEffect(() => {
    if (!picked) return;
    const timer = setTimeout(() => setPicked(null), 2000);
    return () => clearTimeout(timer);
  }, [picked]);

  const all = mergeHistory(runs, workouts);
  const open = all.find((e) => entryId(e) === openId);
  const shown = filterHistory(all, filter);

  /** 달력에서 누른 날짜: 지금 목록의 그날 첫 항목으로 옮기고 잠깐 강조한다 */
  const goTo = (date: string) => {
    const target = shown.find((e) => entryDate(e) === date);
    if (!target) return;
    setPicked({ id: entryId(target) });
    document.getElementById(`entry-${entryId(target)}`)?.scrollIntoView({ block: 'start' });
  };

  const toggleCalendar = () => {
    // 처음 열 때 한 번만 정한다: 가장 최근 기록의 달, 기록이 없으면 이번 달
    if (month === null) setMonth((all[0] ? entryDate(all[0]) : workoutDate(Date.now())).slice(0, 7));
    setCalendar(!calendar);
  };

  const show = (id: string | null) => {
    setOpenId(id);
    window.scrollTo(0, 0);
  };

  if (open) {
    return (
      <div className="wrap">
        <TopBar tab={tab} onTab={onTab} onHelp={onHelp} guest={guest} />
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
      <TopBar tab={tab} onTab={onTab} onHelp={onHelp} guest={guest}>
        <div className="tabs" role="group" aria-label="필터">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>
      </TopBar>
      <div className="log">
        <button type="button" className="chip back" aria-expanded={calendar} onClick={toggleCalendar}>
          {calendar ? '달력 닫기' : '달력 열기'}
        </button>
        {calendar && month && <HistoryCalendar entries={shown} month={month} onMonth={setMonth} onPick={goTo} />}
        {all.length === 0 ? (
          <p className="lead">아직 운동 기록이 없어요.{!guest && ' "운동 기록하기"에서 남길 수 있어요.'}</p>
        ) : shown.length === 0 ? (
          <p className="lead">{FILTERS.find(([key]) => key === filter)![1]} 기록이 없어요.</p>
        ) : (
          <ul className="runs" aria-label="운동 기록">
            {shown.map((e) => (
              <li key={entryId(e)} id={`entry-${entryId(e)}`}>
                <button
                  type="button"
                  className={`head entry${picked?.id === entryId(e) ? ' picked' : ''}`}
                  onClick={() => show(entryId(e))}
                >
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
