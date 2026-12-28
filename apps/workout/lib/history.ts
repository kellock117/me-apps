/**
 * "이전 운동 기록"의 계산(순수 함수, #136·#138): 러닝과 근력을 한 목록으로 합치고, 거르고, 근력 한 건을 요약하고, 달력 한 달을 만든다.
 * 화면·DB를 모른다(history.test.ts로 고정).
 *
 * 주의: 저장된 근력 기록은 calc.ts의 summarize를 쓰지 않는다. 그쪽은 시각 없는 세트를 버려서 옛 기록의 횟수가 사라진다.
 */
import type { Part } from './exercises';
import type { RunRow } from './runs';

export interface SavedSet {
  exercise: string;
  /** 종목 순서 (1부터) */
  ord: number;
  setNo: number;
  reps: number | null;
  unit: string;
  startedAt: number | null;
  endedAt: number | null;
}

/** 저장된 근력 운동 한 번 */
export interface StrengthRow {
  id: string;
  part: Part;
  date: string;
  /** 옛 기록은 시각이 없다 */
  startedAt: number | null;
  endedAt: number | null;
  /** false면 중간에 끝낸 운동 */
  finished: boolean;
  memo: string | null;
  /** ord, setNo 순 */
  sets: SavedSet[];
}

export type Entry = { kind: 'run'; run: RunRow } | { kind: 'strength'; workout: StrengthRow };

export type Filter = 'all' | 'run' | Part;

export const entryId = (e: Entry): string => (e.kind === 'run' ? e.run.id : e.workout.id);
/** 기록의 날짜. 새벽 5시 전 시작은 저장할 때 이미 전날이 돼 있다 */
export const entryDate = (e: Entry): string => rowOf(e).date;
const rowOf = (e: Entry): { date: string; startedAt: number | null } => (e.kind === 'run' ? e.run : e.workout);

/** 최신순: 날짜 → 시작 시각. 시각이 없는 기록은 같은 날짜 안에서 뒤로 간다. */
export function mergeHistory(runs: RunRow[], workouts: StrengthRow[]): Entry[] {
  const all: Entry[] = [
    ...runs.map((run): Entry => ({ kind: 'run', run })),
    ...workouts.map((workout): Entry => ({ kind: 'strength', workout })),
  ];
  return all.sort((a, b) => {
    const [x, y] = [rowOf(a), rowOf(b)];
    return y.date.localeCompare(x.date) || (y.startedAt ?? -Infinity) - (x.startedAt ?? -Infinity) || 0;
  });
}

export const filterHistory = (entries: Entry[], filter: Filter): Entry[] =>
  filter === 'all' ? entries : entries.filter((e) => (e.kind === 'run' ? filter === 'run' : e.workout.part === filter));

/** 달력에 표시하는 종류 */
export type Kind = 'run' | Part;

const KIND_ORDER: Kind[] = ['run', 'upper', 'lower'];

/** 날짜 → 그날 한 운동 종류(겹치면 한 번, 러닝·상체·하체 순) */
export function kindsByDate(entries: Entry[]): Map<string, Kind[]> {
  const found = new Map<string, Set<Kind>>();
  for (const e of entries) {
    const kinds = found.get(entryDate(e)) ?? new Set<Kind>();
    found.set(entryDate(e), kinds.add(e.kind === 'run' ? 'run' : e.workout.part));
  }
  return new Map([...found].map(([date, kinds]) => [date, KIND_ORDER.filter((k) => kinds.has(k))]));
}

/** 'YYYY-MM'의 달력 칸: 1일의 요일(일요일 시작)만큼 null, 그 뒤 날짜('YYYY-MM-DD') */
export function monthCells(month: string): (string | null)[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return [
    ...Array.from<null>({ length: first.getUTCDay() }).fill(null),
    ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
}

/** 'YYYY-MM'에서 delta달 옮긴 달 */
export function shiftMonth(month: string, delta: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

export interface StrengthSummary {
  /** 종목별 횟수. 지금 목록에서 뺀 종목도 저장된 이름 그대로 */
  exercises: { name: string; ord: number; unit: string; reps: (number | null)[] }[];
  setCount: number;
  /** 총 시간(초). 시각이 없으면 null */
  totalSec: number | null;
  /** 휴식 합(초). 시각 없는 세트가 있으면 null. 겹쳐서 음수인 휴식은 더하지 않는다(calc.ts의 summarize와 같다) */
  restSec: number | null;
}

export function summarizeStrength(w: StrengthRow): StrengthSummary {
  const exercises: StrengthSummary['exercises'] = [];
  for (const s of w.sets) {
    let ex = exercises.find((e) => e.ord === s.ord && e.name === s.exercise);
    if (!ex) exercises.push((ex = { name: s.exercise, ord: s.ord, unit: s.unit, reps: [] }));
    ex.reps.push(s.reps);
  }
  const totalSec = w.startedAt === null || w.endedAt === null ? null : Math.round((w.endedAt - w.startedAt) / 1000);
  return { exercises, setCount: w.sets.length, totalSec, restSec: restSecOf(w.sets) };
}

function restSecOf(sets: SavedSet[]): number | null {
  const timed = sets.flatMap((s) => (s.startedAt !== null && s.endedAt !== null ? [{ start: s.startedAt, end: s.endedAt }] : []));
  if (!timed.length || timed.length !== sets.length) return null;
  let rest = 0;
  for (const s of timed) {
    const before = timed.filter((t) => t.start < s.start).map((t) => t.end);
    if (before.length) rest += Math.max(0, Math.round((s.start - Math.max(...before)) / 1000));
  }
  return rest;
}

/** 칼로리 칸: 활동·기초가 다 있으면 합친 총 칼로리, 한쪽만 있으면 그 이름으로 */
export function calorie(run: Pick<RunRow, 'activeKcal' | 'basalKcal'>): { label: string; text: string } {
  const { activeKcal: active, basalKcal: basal } = run;
  const kcal = (n: number) => `${Math.round(n)} kcal`;
  if (active !== null && basal !== null) return { label: '총 칼로리', text: kcal(active + basal) };
  if (active !== null) return { label: '활동 칼로리', text: kcal(active) };
  if (basal !== null) return { label: '기초 칼로리', text: kcal(basal) };
  return { label: '칼로리', text: '-' };
}

/** '2026-11-09' → '2026.11.09 (월)' */
export const dateText = (date: string): string =>
  `${date.replaceAll('-', '.')} (${'일월화수목금토'[new Date(`${date}T00:00:00Z`).getUTCDay()]})`;
