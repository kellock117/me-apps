/**
 * iPhone 건강 앱 내보내기(export.zip)에서 달리기만 뽑는다(#135). 브라우저(가져오기 화면)와 검증 스크립트가 같이 쓴다.
 * - export.xml은 100MB가 넘을 수 있어 태그 단위로 흘려 읽는다. 거리 샘플(Record)과 운동(Workout)의 순서에 기대지 않으려고
 *   달리기·걷기 거리 샘플만 작게 모아 두었다가 마지막에 시간과 출처로 붙인다(같은 출처, 없으면 하나뿐인 다른 출처).
 * - 달린 시간은 Workout의 duration(일시정지 제외)을 그대로 쓴다. 일시정지·재개 이벤트는 짝이 맞지 않아 저장만 한다.
 * 주의: 결과에는 GPS 경로가 들어 있다. 출처 이름(기기 이름)은 실명이 들어갈 수 있어 결과에 담지 않는다.
 */
import { workoutDate } from './calc';
import type { RunDetails, RunInput } from './runs';
import { ExportError, readZip, type ZipEntry } from './zip-reader';

export { ExportError };

const RUNNING = 'HKWorkoutActivityTypeRunning';
const DISTANCE = 'HKQuantityTypeIdentifierDistanceWalkingRunning';
const ACTIVE = 'HKQuantityTypeIdentifierActiveEnergyBurned';
const BASAL = 'HKQuantityTypeIdentifierBasalEnergyBurned';

/* ───── 값 해석 ───── */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (v: string): string =>
  v.includes('&')
    ? v.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (all, e: string) =>
        e.startsWith('#') ? String.fromCodePoint(Number(e[1] === 'x' ? `0${e.slice(1)}` : e.slice(1))) : (ENTITIES[e] ?? all),
      )
    : v;

type Attrs = Record<string, string>;
const attrsOf = (text: string): Attrs => {
  const out: Attrs = {};
  for (const m of text.matchAll(/([\w:.-]+)="([^"]*)"/g)) out[m[1]!] = unescape(m[2]!);
  return out;
};

/** "2026-10-01 07:00:00 +0900" → epoch ms. `new Date(문자열)`은 Safari에서 실패할 수 있어 직접 읽는다. */
export function parseHealthDate(text: string | undefined): number {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) ([+-])(\d\d)(\d\d)$/.exec(text ?? '');
  if (!m) throw new ExportError(`날짜를 읽지 못했어요: ${text ?? '(없음)'}`);
  const [, y, mo, d, h, mi, s, sign, oh, om] = m;
  const offset = (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om)) * 60_000;
  return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)) - offset;
}

/** "1234 cm" → [1234, 'cm'] */
const quantity = (v: string | undefined): [number, string] | null => {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(\S*)\s*$/.exec(v ?? '');
  return m ? [Number(m[1]), m[2]!] : null;
};
const num = (v: string | undefined): number | null => {
  const n = v === undefined || v === '' ? Number.NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};
const round = (v: number, digits: number): number => Math.round(v * 10 ** digits) / 10 ** digits;

const toKm = (v: number, unit: string): number => (unit === 'mi' ? v * 1.609344 : unit === 'm' ? v / 1000 : v);
const toSeconds = (v: number, unit: string): number => (unit === 'min' ? v * 60 : unit === 'hr' || unit === 'h' ? v * 3600 : v);
const toKcal = (v: number, unit: string): number => (unit === 'kJ' ? v / 4.184 : v);

/* ───── XML: 태그를 차례로 읽는다 ───── */

interface Tag {
  name: string;
  /** 속성 부분의 원문(필요할 때만 attrsOf로 푼다) */
  attrs: string;
  closing: boolean;
  selfClosing: boolean;
}

/** 속성값 안의 '>'를 태그 끝으로 착각하지 않는다 */
const TAG = /<(\/?)([A-Za-z_][\w.-]*)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>/y;

/** 글 조각에서 태그를 뽑아 `onTag`에 넘기고, 아직 덜 온 뒷부분을 돌려준다. */
function scan(buf: string, onTag: (t: Tag) => void): string {
  let at = 0;
  for (;;) {
    const lt = buf.indexOf('<', at);
    if (lt < 0) return '';
    const next = buf[lt + 1];
    if (next === undefined) return buf.slice(lt);
    if (next === '!' || next === '?') {
      // 주석·DTD(<!DOCTYPE … [ … ]>)·XML 선언은 건너뛴다
      const rest = buf.slice(lt, lt + 9);
      const end = rest.startsWith('<!--') ? '-->' : rest.startsWith('<!DOCTYPE') ? ']>' : '>';
      const close = buf.indexOf(end, lt + 2);
      if (close < 0) return buf.slice(lt);
      at = close + end.length;
      continue;
    }
    TAG.lastIndex = lt;
    const m = TAG.exec(buf);
    if (!m) {
      // 태그 하나가 이보다 길 수는 없다. 넘으면 XML이 아니다.
      if (buf.length - lt > 100_000) throw new ExportError('export.xml을 읽지 못했어요(형식이 달라요)');
      return buf.slice(lt);
    }
    at = TAG.lastIndex;
    onTag({ closing: m[1] === '/', name: m[2]!, attrs: m[3]!, selfClosing: m[4] === '/' });
  }
}

/* ───── 운동 모으기 ───── */

interface RawWorkout {
  attrs: Attrs;
  meta: Attrs;
  events: Attrs[];
  stats: Attrs[];
  routes: string[];
}

interface Sample {
  source: string;
  start: number;
  end: number;
  meters: number;
}

function collector() {
  const workouts: RawWorkout[] = [];
  const samples: Sample[] = [];
  let current: RawWorkout | null = null;
  let inRoute = false;
  let rootSeen = false;
  let rootClosed = false;

  const onTag = (t: Tag) => {
    if (t.name === 'HealthData') {
      if (t.closing) rootClosed = true;
      else rootSeen = true;
    } else if (t.name === 'Record') {
      if (t.closing || !t.attrs.includes(DISTANCE)) return;
      const a = attrsOf(t.attrs);
      if (a.type !== DISTANCE) return;
      const value = num(a.value);
      if (value === null) return;
      samples.push({
        source: a.sourceName ?? '',
        start: parseHealthDate(a.startDate),
        end: parseHealthDate(a.endDate),
        meters: toKm(value, a.unit ?? 'km') * 1000,
      });
    } else if (t.name === 'Workout') {
      if (t.closing || t.selfClosing) {
        const done = t.closing ? current : { attrs: attrsOf(t.attrs), meta: {}, events: [], stats: [], routes: [] };
        if (done && done.attrs.workoutActivityType === RUNNING) workouts.push(done);
        current = null;
      } else current = { attrs: attrsOf(t.attrs), meta: {}, events: [], stats: [], routes: [] };
    } else if (current) {
      if (t.name === 'WorkoutRoute') inRoute = !t.closing && !t.selfClosing;
      else if (t.closing) return;
      else if (t.name === 'MetadataEntry' && !inRoute) {
        const a = attrsOf(t.attrs);
        if (a.key) current.meta[a.key] = a.value ?? '';
      } else if (t.name === 'WorkoutEvent') current.events.push(attrsOf(t.attrs));
      else if (t.name === 'WorkoutStatistics') current.stats.push(attrsOf(t.attrs));
      else if (t.name === 'FileReference') {
        const path = attrsOf(t.attrs).path;
        if (path) current.routes.push(path);
      }
    }
  };
  return { onTag, workouts, samples, complete: () => rootSeen && rootClosed };
}

/* ───── GPX ───── */

/** GPX의 trkpt를 [시작부터 초, 위도, 경도, 고도(m), 속도(m/s)]로 읽는다. */
export function parseGpx(xml: string, startMs: number): NonNullable<RunDetails['route']> {
  const points: NonNullable<RunDetails['route']> = [];
  for (const m of xml.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
    const a = attrsOf(m[1]!);
    const lat = num(a.lat);
    const lon = num(a.lon);
    if (lat === null || lon === null) continue;
    const body = m[2]!;
    const tag = (name: string) => new RegExp(`<${name}>([^<]*)</${name}>`).exec(body)?.[1];
    const time = Date.parse(tag('time') ?? ''); // GPX 시각은 ISO 8601이라 그대로 읽힌다
    const ele = num(tag('ele'));
    const speed = num(tag('speed'));
    points.push([
      Number.isNaN(time) ? null : Math.round((time - startMs) / 1000),
      round(lat, 6),
      round(lon, 6),
      ele === null ? null : round(ele, 1),
      speed === null ? null : round(speed, 2),
    ]);
  }
  return points;
}

/* ───── 하나의 달리기로 만들기 ───── */

function toRun(w: RawWorkout, samples: Sample[], routes: Map<string, string>): RunInput {
  const start = parseHealthDate(w.attrs.startDate);
  const end = parseHealthDate(w.attrs.endDate);
  const duration = num(w.attrs.duration);
  const durationSec = duration === null ? Math.round((end - start) / 1000) : Math.round(toSeconds(duration, w.attrs.durationUnit ?? 'min'));

  const stat = (type: string): number | null => {
    const found = w.stats.filter((s) => s.type === type && num(s.sum) !== null);
    if (!found.length) return null;
    return found.reduce((sum, s) => {
      const v = Number(s.sum);
      return sum + (type === DISTANCE ? toKm(v, s.unit ?? 'km') : toKcal(v, s.unit ?? 'kcal'));
    }, 0);
  };
  // 옛 내보내기는 통계 태그 대신 Workout 속성에 총거리가 있다
  const legacy = num(w.attrs.totalDistance);
  const km = stat(DISTANCE) ?? (legacy === null ? null : toKm(legacy, w.attrs.totalDistanceUnit ?? 'km'));
  const distanceKm = km === null ? null : round(km, 4);

  const offset = (ms: number) => Math.round((ms - start) / 1000);
  const details: RunDetails = { elapsedSec: offset(end) };

  // 첫 샘플은 운동 시작보다 조금 먼저 시작할 수 있어, 시작 시각이 아니라 구간의 가운데가 운동 안인지 본다
  const during = samples.filter((s) => (s.start + s.end) / 2 >= start && (s.start + s.end) / 2 < end);
  let picked = during.filter((s) => s.source === (w.attrs.sourceName ?? ''));
  // 건강 앱 기록은 운동과 샘플의 출처 이름이 다를 수 있다. 다른 출처가 하나뿐일 때만 쓴다(여럿이면 섞인다)
  if (!picked.length && new Set(during.map((s) => s.source)).size === 1) picked = during;
  const own = picked
    .sort((a, b) => a.start - b.start)
    .map((s): [number, number, number] => [offset(s.start), Math.round((s.end - s.start) / 1000), round(s.meters, 1)]);
  if (own.length) details.samples = own;

  if (w.events.length) {
    details.events = w.events.map((e) => {
      const d = num(e.duration);
      return [
        (e.type ?? '').replace('HKWorkoutEventType', ''),
        offset(parseHealthDate(e.date)),
        d === null ? null : Math.round(toSeconds(d, e.durationUnit ?? 'min')),
      ];
    });
  }

  if (w.routes.length) {
    const points = w.routes.flatMap((path) => {
      const file = [...routes.keys()].find((name) => name.endsWith(path));
      // 경로를 빼고 저장하면 다시 가져와도 채워지지 않아서, 파일이 없으면 전체를 멈춘다
      if (file === undefined) throw new ExportError(`경로 파일이 zip에 없어요: ${path}`);
      return parseGpx(routes.get(file)!, start);
    });
    if (points.length) details.route = points;
  }

  const elevation = quantity(w.meta.HKElevationAscended);
  if (elevation) details.elevationM = round(elevation[1] === 'cm' ? elevation[0] / 100 : elevation[0], 1);
  const temperature = quantity(w.meta.HKWeatherTemperature);
  if (temperature) details.temperatureC = round(temperature[1] === 'degF' ? ((temperature[0] - 32) * 5) / 9 : temperature[0], 1);
  const humidity = quantity(w.meta.HKWeatherHumidity);
  // 건강 앱은 습도를 100배로 적기도 한다(5500 % = 55%)
  if (humidity) details.humidityPct = round(humidity[0] > 100 ? humidity[0] / 100 : humidity[0], 1);
  const active = stat(ACTIVE) ?? num(w.attrs.totalEnergyBurned);
  if (active !== null) details.activeKcal = round(active, 1);
  const basal = stat(BASAL);
  if (basal !== null) details.basalKcal = round(basal, 1);
  if (w.meta.HKIndoorWorkout !== undefined) details.indoor = w.meta.HKIndoorWorkout === '1';

  return {
    date: workoutDate(start),
    startedAt: start,
    durationSec,
    distanceKm,
    paceSec: distanceKm && distanceKm > 0 ? Math.round(durationSec / distanceKm) : null,
    details,
  };
}

/* ───── 입구 ───── */

async function textOf(entry: ZipEntry): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  for await (const chunk of entry.chunks()) text += decoder.decode(chunk, { stream: true });
  return text + decoder.decode();
}

/**
 * export.zip을 읽어 달리기를 시작 시각 순으로 돌려준다. 파일이 잘못됐으면 ExportError(사용자에게 보여 줄 문장).
 * @param onProgress 읽은 비율(0~1)
 */
export async function readHealthExport(file: Blob, onProgress?: (ratio: number) => void): Promise<RunInput[]> {
  const entries = await readZip(file);
  const xml = entries.find((e) => /(^|\/)export\.xml$/.test(e.name));
  if (!xml) throw new ExportError('export.xml이 없어요. 건강 앱에서 내보낸 export.zip을 골라 주세요');

  const { onTag, workouts, samples, complete } = collector();
  const decoder = new TextDecoder();
  let rest = '';
  let read = 0;
  for await (const chunk of xml.chunks()) {
    read += chunk.byteLength;
    rest = scan(rest + decoder.decode(chunk, { stream: true }), onTag);
    onProgress?.(xml.size ? Math.min(1, read / xml.size) : 0);
  }
  scan(rest + decoder.decode(), onTag);
  if (!complete()) throw new ExportError('export.xml이 끝까지 있지 않아요. 내보내기를 다시 해 주세요');

  const routes = new Map<string, string>();
  for (const e of entries) if (e.name.endsWith('.gpx')) routes.set(e.name, await textOf(e));

  return workouts.map((w) => toRun(w, samples, routes)).sort((a, b) => a.startedAt - b.startedAt);
}
