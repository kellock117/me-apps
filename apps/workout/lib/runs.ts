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

/** 목록·상세에 보여 주는 값. 상세 jsonb는 통째로 읽지 않고 칼로리·고도 값만 꺼낸다(경로·샘플은 화면에 가지 않는다) */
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
}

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
