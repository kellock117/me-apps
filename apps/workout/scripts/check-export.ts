/**
 * 실제 export.zip을 앱과 같은 해석기로 읽어 보는 읽기 전용 점검(#135). DB에 쓰지 않는다.
 *
 *   pnpm --filter workout check:export <export.zip의 절대 경로>
 *
 * 개인 값(날짜·거리·좌표)은 찍지 않고, 해석이 맞는지 볼 수 있는 개수·차이·단위만 찍는다.
 */
import { openAsBlob } from 'node:fs';
import { parseHealthDate, readHealthExport } from '../lib/health-export';
import { MAX_RUN_BYTES, overlapping } from '../lib/runs';
import { runImportSchema } from '../lib/validation';
import { readZip } from '../lib/zip-reader';

const path = process.argv[2];
if (!path) throw new Error('export.zip 경로를 주세요');
const file = await openAsBlob(path);
const started = Date.now();
const runs = await readHealthExport(file);
const seconds = (Date.now() - started) / 1000;

const count = (test: (r: (typeof runs)[number]) => unknown) => runs.filter(test).length;
/** 거리 샘플 합과 총거리의 차이(%) */
const gaps = runs
  .filter((r) => r.distanceKm && r.details.samples)
  .map((r) => Math.abs(r.details.samples!.reduce((s, [, , m]) => s + m, 0) / 1000 / r.distanceKm! - 1) * 100);
const range = (values: (number | undefined)[]) => {
  const v = values.filter((x): x is number => x !== undefined);
  return v.length ? `${Math.min(...v)} ~ ${Math.max(...v)} (${v.length}건)` : '없음';
};
const bytes = runs.map((r) => new TextEncoder().encode(JSON.stringify(r)).length);

console.log(`읽는 데 ${seconds.toFixed(1)}초`);
console.log(`달리기 ${runs.length}건 · 경로 있음 ${count((r) => r.details.route)}건 · 거리 없음 ${count((r) => r.distanceKm === null)}건`);
console.log(`거리 샘플 있음 ${count((r) => r.details.samples)}건 · 시간 겹침 ${overlapping(runs).length}건`);
console.log(`달린 시간이 경과 시간보다 긴 기록 ${count((r) => r.durationSec > r.details.elapsedSec + 1)}건`);
console.log(
  `샘플 합과 총거리 차이: 최대 ${gaps.length ? Math.max(...gaps).toFixed(1) : '-'}% · 1% 넘는 기록 ${gaps.filter((g) => g > 1).length}건`,
);
console.log(`페이스(분/km) 3~15를 벗어난 기록 ${count((r) => r.paceSec !== null && (r.paceSec < 180 || r.paceSec > 900))}건`);
console.log(`고도 상승(m) ${range(runs.map((r) => r.details.elevationM))}`);
console.log(`기온(°C) ${range(runs.map((r) => r.details.temperatureC))}`);
console.log(`습도(%) ${range(runs.map((r) => r.details.humidityPct))}`);
console.log(`칼로리 있음 ${count((r) => r.details.activeKcal !== undefined)}건 · 가장 큰 한 건 ${Math.max(0, ...bytes)}바이트`);
// 서버 액션의 검증 규칙을 미리 거쳐 본다(값은 찍지 않고 걸린 칸 이름만)
const bad = runs.flatMap(
  (r) =>
    runImportSchema.safeParse(r).error?.issues.map((i) => i.path.map((x) => (typeof x === 'number' ? '*' : String(x))).join('.')) ?? [],
);
console.log(`스키마 검증 실패 ${count((r) => !runImportSchema.safeParse(r).success)}건 ${[...new Set(bad)].join(', ')}`);
console.log(`요청 한도(${MAX_RUN_BYTES}바이트) 초과 ${bytes.filter((b) => b > MAX_RUN_BYTES).length}건`);
console.log(`전체 저장 크기 ${(bytes.reduce((a, b) => a + b, 0) / 1024).toFixed(0)}KB`);

// 파일에 적힌 단위를 그대로 모은다(해석기의 단위 가정 확인)
const units = new Set<string>();
const xml = (await readZip(file)).find((e) => e.name.endsWith('export.xml'))!;
const decoder = new TextDecoder();
let rest = '';
for await (const chunk of xml.chunks()) {
  const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
  rest = lines.pop() ?? '';
  for (const line of lines) {
    const m = /<MetadataEntry key="(HKElevationAscended|HKWeather\w+)" value="-?[\d.]+ *([^"]*)"/.exec(line);
    if (m) units.add(`${m[1]}=${m[2]}`);
  }
}
console.log(`파일의 단위: ${[...units].sort().join(', ') || '없음'}`);

// 거리 샘플이 안 붙은 달리기: 그 시간대의 샘플과 출처 이름이 어떻게 다른지 본다(이름은 찍지 않는다)
const missing = runs.filter((r) => !r.details.samples);
if (missing.length) {
  const attr = (line: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(line)?.[1] ?? '';
  const workoutSource = new Map<number, string>();
  const found = new Map<number, Map<string, { count: number; km: number }>>();
  const tail = new TextDecoder();
  let left = '';
  for await (const chunk of xml.chunks()) {
    const lines = (left + tail.decode(chunk, { stream: true })).split('\n');
    left = lines.pop() ?? '';
    for (const line of lines) {
      if (line.includes('<Workout ')) workoutSource.set(parseHealthDate(attr(line, 'startDate')), attr(line, 'sourceName'));
      if (!line.includes('<Record type="HKQuantityTypeIdentifierDistanceWalkingRunning"')) continue;
      const at = parseHealthDate(attr(line, 'startDate'));
      const run = missing.find((r) => at >= r.startedAt - 60_000 && at < r.startedAt + r.details.elapsedSec * 1000);
      if (!run) continue;
      const bySource = found.get(run.startedAt) ?? new Map<string, { count: number; km: number }>();
      const s = bySource.get(attr(line, 'sourceName')) ?? { count: 0, km: 0 };
      bySource.set(attr(line, 'sourceName'), { count: s.count + 1, km: s.km + Number(attr(line, 'value')) });
      found.set(run.startedAt, bySource);
    }
  }
  const plain = (v: string) => v.normalize('NFKC').replace(/\s+/g, '');
  const kind = (v: string) => (/watch/i.test(v) ? 'Watch' : /iphone/i.test(v) ? 'iPhone' : /nike|nrc/i.test(v) ? 'Nike' : '그 밖');
  console.log(`\n샘플이 없는 달리기 ${missing.length}건`);
  missing.forEach((r, i) => {
    const own = workoutSource.get(r.startedAt) ?? '';
    const groups = [...(found.get(r.startedAt) ?? [])].map(([source, s]) => {
      const same = source === own ? '이름 같음' : plain(source) === plain(own) ? '공백만 다름' : '이름 다름';
      return `[${kind(source)} · ${same} · ${s.count}개 · 총거리의 ${Math.round((s.km / r.distanceKm!) * 100)}%]`;
    });
    console.log(`  ${i + 1}) 운동 출처 ${kind(own)} → 샘플 ${groups.join(' ') || '없음'}`);
  });
}

// 샘플 합이 총거리와 1% 넘게 다른 기록: 비율과 샘플 수만
for (const r of runs) {
  if (!r.distanceKm || !r.details.samples) continue;
  const ratio = (r.details.samples.reduce((s, [, , m]) => s + m, 0) / 1000 / r.distanceKm) * 100;
  if (Math.abs(ratio - 100) > 1)
    console.log(
      `차이 큰 기록: 총거리의 ${ratio.toFixed(1)}% · 샘플 ${r.details.samples.length}개 · 경로 ${r.details.route ? '있음' : '없음'}`,
    );
}
