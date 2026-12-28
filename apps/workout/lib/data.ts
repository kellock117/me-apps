/**
 * 운동 앱의 DB 접근(서버 전용). Supabase는 서버에서 secret 키로만 부른다.
 * 읽기는 서버 컴포넌트(page.tsx), 쓰기는 서버 액션(actions.ts)이 이 파일의 함수를 쓴다.
 */
import 'server-only';
import { createAdminClient } from '@me/core/server/supabase';
import { workoutDate, type PrevSets, type Session } from './calc';
import type { StrengthRow } from './history';
import { closestRun, routeLatLngs, type LatLng, type RunDetails, type RunRow } from './runs';
import type { Part } from './exercises';
import type { FinishInput, RunImportInput, RunManualInput } from './validation';

/** 임시 저장은 한 줄(id='current')만 쓴다 */
const DRAFT_ID = 'current';

export interface PrevInfo {
  prev: PrevSets;
  /** 지난 기록의 날짜(YYYY-MM-DD). 기록이 없으면 null */
  date: string | null;
}

/**
 * 같은 구분(상체/하체)의 가장 최근 운동에서 종목별 세트 번호·횟수를 읽는다.
 * "가장 최근"은 날짜 → 시작 시각 순. 시각이 없는 옛 기록(11/09)은 같은 날짜 안에서 뒤로 간다.
 */
export async function getPrevSets(part: Part): Promise<PrevInfo> {
  const db = createAdminClient();
  const { data: last, error } = await db
    .from('workout_sessions')
    .select('id, date')
    .eq('part', part)
    .order('date', { ascending: false })
    .order('started_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`지난 기록을 읽지 못했어요: ${error.message}`);
  if (!last) return { prev: {}, date: null };

  const { data: sets, error: e2 } = await db
    .from('workout_sets')
    .select('exercise, set_no, reps')
    .eq('session_id', last.id)
    .order('ord')
    .order('set_no');
  if (e2) throw new Error(`지난 세트를 읽지 못했어요: ${e2.message}`);

  const prev: PrevSets = {};
  for (const s of sets ?? []) (prev[s.exercise] ??= []).push({ n: s.set_no, r: s.reps ?? 0 });
  return { prev, date: last.date };
}

/** 진행 중이던 운동의 임시 저장(다른 기기에서 이어하기용). 없으면 null. */
export async function getDraft(): Promise<Session | null> {
  const { data, error } = await createAdminClient().from('workout_drafts').select('state').eq('id', DRAFT_ID).maybeSingle();
  if (error) throw new Error(`임시 저장을 읽지 못했어요: ${error.message}`);
  return (data?.state as unknown as Session | null) ?? null;
}

export async function putDraft(state: unknown): Promise<void> {
  const { error } = await createAdminClient()
    .from('workout_drafts')
    .upsert({ id: DRAFT_ID, state: state as never, updated_at: new Date().toISOString() });
  if (error) throw new Error(`임시 저장에 실패했어요: ${error.message}`);
}

export async function deleteDraft(): Promise<void> {
  const { error } = await createAdminClient().from('workout_drafts').delete().eq('id', DRAFT_ID);
  if (error) throw new Error(`임시 저장을 지우지 못했어요: ${error.message}`);
}

/**
 * 끝난 운동을 저장한다. 세션 id로 upsert하고 세트는 지웠다가 다시 넣어서, 몇 번을 눌러도 결과가 같다(멱등).
 * 날짜는 클라이언트 값이 아니라 시작 시각에서 서버가 계산한다 (새벽 5시 전은 전날).
 */
export async function saveSession(input: FinishInput): Promise<void> {
  const db = createAdminClient();
  const { error } = await db.from('workout_sessions').upsert({
    id: input.id,
    part: input.part,
    date: workoutDate(input.startedAt),
    started_at: new Date(input.startedAt).toISOString(),
    ended_at: new Date(input.endedAt).toISOString(),
    finished: input.finished,
    memo: input.memo || null,
  });
  if (error) throw new Error(`운동 기록 저장에 실패했어요: ${error.message}`);

  const del = await db.from('workout_sets').delete().eq('session_id', input.id);
  if (del.error) throw new Error(`이전 세트를 정리하지 못했어요: ${del.error.message}`);

  const { error: e2 } = await db.from('workout_sets').insert(
    input.sets.map((s) => ({
      session_id: input.id,
      exercise: s.exercise,
      ord: s.ord,
      set_no: s.setNo,
      reps: s.reps,
      unit: s.unit,
      started_at: new Date(s.startedAt).toISOString(),
      ended_at: new Date(s.endedAt).toISOString(),
      // 무게 등 나중에 늘릴 값을 위한 칸. 지금은 "추가 세트"만 표시한다.
      extra: s.extra ? { added: true } : null,
      edited: s.edited,
    })),
  );
  if (e2) throw new Error(`세트 저장에 실패했어요: ${e2.message}`);
}

/** 그날의 달리기(대조용). `source`를 주면 그 출처만. */
async function runsOn(date: string, source?: 'manual') {
  let query = createAdminClient().from('workout_runs').select('id, date, started_at, distance_km').eq('date', date);
  if (source) query = query.eq('source', source);
  const { data, error } = await query;
  if (error) throw new Error(`달리기 기록을 읽지 못했어요: ${error.message}`);
  return data.map((r) => ({ id: r.id, date: r.date, startedAt: Date.parse(r.started_at), distanceKm: r.distance_km }));
}

/** 저장할 행. 날짜와 페이스는 서버에서 계산한다. */
const runRow = (run: { startedAt: number; durationSec: number; distanceKm: number | null }) => ({
  date: workoutDate(run.startedAt),
  started_at: new Date(run.startedAt).toISOString(),
  duration_sec: run.durationSec,
  distance_km: run.distanceKm,
  pace_sec: run.distanceKm ? Math.round(run.durationSec / run.distanceKm) : null,
});

/**
 * 가져온 달리기 한 건을 넣는다. 같은 시작 시각의 가져온 기록이 있으면 덮지 않고 'skipped'.
 * 같은 달리기인 수기 기록이 있으면 가장 가까운 하나를 가져온 값으로 덮고 'replaced'(덮인 행은 'import'가 되어 다시 덮이지 않는다).
 * (유일 인덱스가 부분 인덱스라 upsert 대신 중복 오류로 가른다)
 */
export async function insertImportedRun(run: RunImportInput): Promise<'added' | 'skipped' | 'replaced'> {
  const db = createAdminClient();
  const row = { source: 'import', ...runRow(run), details: run.details };

  // 이미 가져온 기록이면 수기 기록을 건드리기 전에 끝낸다
  const { data: imported, error: readError } = await db
    .from('workout_runs')
    .select('id')
    .eq('source', 'import')
    .eq('started_at', row.started_at)
    .limit(1);
  if (readError) throw new Error(`달리기 기록을 읽지 못했어요: ${readError.message}`);
  if (imported.length) return 'skipped';

  const target = closestRun({ date: row.date, startedAt: run.startedAt, distanceKm: run.distanceKm }, await runsOn(row.date, 'manual'));
  if (target) {
    const { data, error } = await db.from('workout_runs').update(row).eq('id', target.id).eq('source', 'manual').select('id');
    if (error?.code === '23505') return 'skipped';
    if (error) throw new Error(`달리기 저장에 실패했어요: ${error.message}`);
    if (data.length) return 'replaced';
  }

  const { error } = await db.from('workout_runs').insert(row);
  if (!error) return 'added';
  if (error.code === '23505') return 'skipped';
  throw new Error(`달리기 저장에 실패했어요: ${error.message}`);
}

/** 수기 달리기를 넣는다. 같은 달리기인 기록(출처 무관)이 있으면 넣지 않고 'exists'. */
export async function insertManualRun(run: RunManualInput): Promise<'added' | 'exists'> {
  const row = { source: 'manual', ...runRow(run) };
  if (closestRun({ date: row.date, startedAt: run.startedAt, distanceKm: run.distanceKm }, await runsOn(row.date))) return 'exists';
  const { error } = await createAdminClient().from('workout_runs').insert(row);
  if (error) throw new Error(`달리기 저장에 실패했어요: ${error.message}`);
  return 'added';
}

/** PostgREST는 한 번에 1000행까지만 준다 */
const PAGE = 1000;

const numberOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

/** 모든 달리기를 최신순으로. 상세는 칼로리·고도 값과 경로의 둘째 점(지도를 그릴 수 있는지)만 읽는다. 좌표는 돌려주지 않는다. */
export async function listRuns(): Promise<RunRow[]> {
  const db = createAdminClient();
  const rows: RunRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('workout_runs')
      .select(
        'id, date, started_at, duration_sec, distance_km, pace_sec, active_kcal:details->activeKcal, basal_kcal:details->basalKcal, elevation_m:details->elevationM, second_point:details->route->1',
      )
      .order('date', { ascending: false })
      .order('started_at', { ascending: false })
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`달리기 기록을 읽지 못했어요: ${error.message}`);
    for (const r of data) {
      rows.push({
        id: r.id,
        date: r.date,
        startedAt: Date.parse(r.started_at),
        durationSec: r.duration_sec,
        distanceKm: r.distance_km,
        paceSec: r.pace_sec,
        activeKcal: numberOrNull(r.active_kcal),
        basalKcal: numberOrNull(r.basal_kcal),
        elevationM: numberOrNull(r.elevation_m),
        hasRoute: Array.isArray(r.second_point),
      });
    }
    if (data.length < PAGE) return rows;
  }
}

/** 달리기 한 건의 경로. 기록이나 경로가 없으면 빈 배열. 게스트에게 열지 않는다(집 위치가 드러난다). */
export async function getRoute(id: string): Promise<LatLng[]> {
  const { data, error } = await createAdminClient().from('workout_runs').select('route:details->route').eq('id', id).maybeSingle();
  if (error) throw new Error(`달리기 경로를 읽지 못했어요: ${error.message}`);
  return routeLatLngs((data?.route as unknown as RunDetails['route'] | null) ?? []);
}

const time = (v: string | null): number | null => (v === null ? null : Date.parse(v));

/** 모든 근력 운동을 세트와 함께(#136). 정렬은 화면 쪽(mergeHistory)이 한다. 세트는 운동에 끼워 읽어 1000행 한도를 운동 수로만 센다. */
export async function listWorkouts(): Promise<StrengthRow[]> {
  const db = createAdminClient();
  const rows: StrengthRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('workout_sessions')
      .select('id, part, date, started_at, ended_at, finished, memo, workout_sets(exercise, ord, set_no, reps, unit, started_at, ended_at)')
      .order('id')
      .order('ord', { referencedTable: 'workout_sets' })
      .order('set_no', { referencedTable: 'workout_sets' })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`운동 기록을 읽지 못했어요: ${error.message}`);
    for (const w of data) {
      rows.push({
        id: w.id,
        part: w.part as Part,
        date: w.date,
        startedAt: time(w.started_at),
        endedAt: time(w.ended_at),
        finished: w.finished,
        memo: w.memo,
        sets: w.workout_sets.map((s) => ({
          exercise: s.exercise,
          ord: s.ord,
          setNo: s.set_no,
          reps: s.reps,
          unit: s.unit,
          startedAt: time(s.started_at),
          endedAt: time(s.ended_at),
        })),
      });
    }
    if (data.length < PAGE) return rows;
  }
}
