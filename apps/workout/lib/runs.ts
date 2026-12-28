/**
 * 달리기 기록의 모양과 계산(순수 함수, #135). 화면·서버 액션·해석기가 같이 쓴다.
 * 매일 백업에 통째로 들어가므로 상세 데이터는 객체 대신 숫자 배열로 담는다.
 */

export interface RunDetails {
  /** 일시정지를 포함한 전체 경과 시간(초) */
  elapsedSec: number;
  /** 거리 샘플: [시작부터 초, 구간 초, 미터] */
  samples?: [number, number, number][];
  /** 운동 이벤트: [종류(Pause·Resume·Segment 등), 시작부터 초, 길이 초] */
  events?: [string, number, number | null][];
  /** GPS 경로: [시작부터 초, 위도, 경도, 고도 m, 속도 m/s]. 게스트에게 보내지 않는다 */
  route?: [number | null, number, number, number | null, number | null][];
  elevationM?: number;
  temperatureC?: number;
  humidityPct?: number;
  activeKcal?: number;
  basalKcal?: number;
  indoor?: boolean;
}

export interface RunInput {
  /** 서울 기준 날짜(YYYY-MM-DD), 새벽 5시 전 시작은 전날 */
  date: string;
  /** 시작 시각(epoch ms) */
  startedAt: number;
  /** 일시정지를 뺀 시간(초) */
  durationSec: number;
  distanceKm: number | null;
  /** 1km당 초 */
  paceSec: number | null;
  details: RunDetails;
}

/** 서버 액션 본문 기본 한도(1MB)보다 작게. 넘는 건은 보내지 않고 실패로 알린다. */
export const MAX_RUN_BYTES = 900_000;

/** 목록·상세에 보여 주는 값. 상세 jsonb는 통째로 읽지 않는다(샘플은 화면에 가지 않고, 경로는 상세를 열 때 따로 읽는다) */
export interface RunRow {
  id: string;
  date: string;
  startedAt: number;
  durationSec: number;
  distanceKm: number | null;
  paceSec: number | null;
  activeKcal: number | null;
  basalKcal: number | null;
  elevationM: number | null;
  /** 지도를 그릴 수 있는 경로(점 2개 이상)가 있는가. 좌표는 담지 않는다 */
  hasRoute: boolean;
}

/** 지도에 그리는 점: [위도, 경도] */
export type LatLng = [number, number];

/** 저장된 경로에서 지도에 필요한 위도·경도만 남긴다(시간·고도·속도는 보내지 않는다) */
export const routeLatLngs = (route: NonNullable<RunDetails['route']>): LatLng[] => route.map(([, lat, lon]) => [lat, lon]);

/** 시간이 겹치는 기록(이중 기록 의심)의 시작 시각들. 합치지 않고 표시만 한다. */
export function overlapping(runs: RunInput[]): number[] {
  const sorted = [...runs].sort((a, b) => a.startedAt - b.startedAt);
  const hit = new Set<number>();
  let last: RunInput | null = null;
  const endOf = (r: RunInput) => r.startedAt + r.details.elapsedSec * 1000;
  for (const run of sorted) {
    if (last && run.startedAt < endOf(last)) hit.add(last.startedAt).add(run.startedAt);
    if (!last || endOf(run) > endOf(last)) last = run;
  }
  return [...hit].sort((a, b) => a - b);
}

/** 1km당 초 → `6'05"` */
export const paceText = (paceSec: number | null): string =>
  paceSec === null ? '-' : `${Math.floor(paceSec / 60)}'${String(paceSec % 60).padStart(2, '0')}"`;

export const distanceText = (km: number | null): string => (km === null ? '-' : `${km.toFixed(2)} km`);

/** 거리 차이가 이 값(km) 이하면 같은 달리기다(경계 포함) */
export const SAME_RUN_KM = 0.1;
/** 0.1km 경계가 부동소수점 오차(1.1 - 1.0 > 0.1)로 빠지지 않게 하는 여유 */
const EPSILON_KM = 1e-9;

export type MatchRun = Pick<RunRow, 'date' | 'startedAt' | 'distanceKm'>;

/**
 * 수기·가져온 기록 대조(#137): 날짜가 같고 거리 차이가 0.1km 이내인 후보 중 거리가 가장 가까운 하나.
 * 거리 차이가 같으면 시작 시각이 더 가까운 것. 거리가 없는 기록은 어느 것과도 같지 않다.
 */
export function closestRun<T extends MatchRun>(run: MatchRun, candidates: T[]): T | null {
  const km = run.distanceKm;
  if (km === null) return null;
  const gap = (c: T) => Math.abs((c.distanceKm ?? Infinity) - km);
  const late = (c: T) => Math.abs(c.startedAt - run.startedAt);
  const same = candidates.filter((c) => c.date === run.date && gap(c) <= SAME_RUN_KM + EPSILON_KM);
  return same.sort((a, b) => (Math.abs(gap(a) - gap(b)) > EPSILON_KM ? gap(a) - gap(b) : late(a) - late(b)))[0] ?? null;
}

/** 입력한 날짜(YYYY-MM-DD)와 시각(HH:MM)을 서울 시각의 epoch ms로. 비었거나 없는 날짜면 null. */
export function seoulTime(date: string, time: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const t = Date.parse(`${date}T${time}:00+09:00`);
  // 2월 30일처럼 다음 달로 넘어가는 날짜는 거른다
  return Number.isNaN(t) || new Date(t + 9 * 3_600_000).toISOString().slice(0, 10) !== date ? null : t;
}
