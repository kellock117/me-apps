import { describe, expect, it } from 'vitest';
import { parseHealthDate, readHealthExport } from './health-export';
import { exportXml, exportZip, zip, type FixtureRun } from './health-export.fixture';
import { overlapping } from './runs';

const blob = (b: Buffer) => new Blob([new Uint8Array(b)]);
const RUN: FixtureRun = { start: '2030-01-10 07:00:00', end: '2030-01-10 07:21:00', minutes: 20, km: 3.2, route: true };

describe('readHealthExport', () => {
  it('달리기의 값과 상세를 읽는다', async () => {
    const [run] = await readHealthExport(blob(exportZip([RUN])));
    expect(run).toMatchObject({ date: '2030-01-10', durationSec: 1200, distanceKm: 3.2, paceSec: 375 });
    expect(run!.startedAt).toBe(Date.parse('2030-01-10T07:00:00+09:00'));
    expect(run!.details).toMatchObject({
      elapsedSec: 1260,
      samples: [[0, 1260, 3200]],
      events: [['Pause', 1260, null]],
      elevationM: 15,
      temperatureC: 20,
      humidityPct: 55,
      activeKcal: 200,
      indoor: false,
    });
    expect(run!.details.route).toEqual([
      [0, 37.5283, 126.9186, 10.5, 2.7],
      [60, 37.5256, 126.9176, 10.5, 2.7],
    ]);
  });

  it('새벽 5시 전 시작은 전날이고, 값이 없는 항목은 비운다', async () => {
    const [run] = await readHealthExport(blob(exportZip([{ start: '2030-01-10 04:59:00', end: '2030-01-10 05:10:00', minutes: 10 }])));
    expect(run).toMatchObject({ date: '2030-01-09', distanceKm: null, paceSec: null });
    expect(run!.details.samples).toBeUndefined();
    expect(run!.details.route).toBeUndefined();
  });

  it('달리기가 아닌 운동은 빼고, 같은 출처의 샘플이 있으면 다른 출처는 뺀다', async () => {
    const extra = [
      ' <Record type="HKQuantityTypeIdentifierDistanceWalkingRunning" sourceName="다른 기기" unit="km" startDate="2030-01-10 07:05:00 +0900" endDate="2030-01-10 07:06:00 +0900" value="9"/>',
      ' <Workout workoutActivityType="HKWorkoutActivityTypeWalking" duration="30" durationUnit="min" startDate="2030-01-10 12:00:00 +0900" endDate="2030-01-10 12:30:00 +0900"/>',
    ].join('\n');
    const runs = await readHealthExport(blob(zip({ 'apple_health_export/export.xml': exportXml([{ ...RUN, route: false }], extra) })));
    expect(runs).toHaveLength(1);
    expect(runs[0]!.details.samples).toHaveLength(1);
  });

  it('같은 출처의 샘플이 없으면 하나뿐인 다른 출처를 쓰고, 둘 이상이면 붙이지 않는다', async () => {
    const record = (source: string) =>
      ` <Record type="HKQuantityTypeIdentifierDistanceWalkingRunning" sourceName="${source}" unit="km" startDate="2030-01-10 07:05:00 +0900" endDate="2030-01-10 07:06:00 +0900" value="1"/>`;
    const read = async (extra: string) => {
      const xml = exportXml([{ ...RUN, route: false, km: undefined }], extra);
      const [run] = await readHealthExport(blob(zip({ 'apple_health_export/export.xml': xml })));
      return run!.details.samples;
    };
    expect(await read(record('다른 기기'))).toEqual([[300, 60, 1000]]);
    expect(await read(`${record('다른 기기')}\n${record('또 다른 기기')}`)).toBeUndefined();
  });

  it('운동 시작보다 조금 먼저 시작한 샘플도 붙이고, 대부분이 밖인 샘플은 뺀다', async () => {
    const record = (from: string, to: string) =>
      ` <Record type="HKQuantityTypeIdentifierDistanceWalkingRunning" sourceName="시험 기기" unit="km" startDate="2030-01-10 ${from} +0900" endDate="2030-01-10 ${to} +0900" value="1"/>`;
    const extra = [record('06:59:50', '07:05:00'), record('06:50:00', '07:00:30')].join('\n');
    const xml = exportXml([{ ...RUN, route: false, km: undefined }], extra);
    const [run] = await readHealthExport(blob(zip({ 'apple_health_export/export.xml': xml })));
    expect(run!.details.samples).toEqual([[-10, 310, 1000]]);
  });

  it('조각 경계에서 태그와 한글이 잘려도 같다', async () => {
    const many = Array.from({ length: 3000 }, (_, i): FixtureRun => {
      const day = new Date(Date.UTC(2030, 0, 1 + i)).toISOString().slice(0, 10);
      return { start: `${day} 07:00:00`, end: `${day} 07:20:00`, minutes: 20, km: 3, source: '시험 달리기 앱' };
    });
    const runs = await readHealthExport(blob(exportZip(many)));
    expect(runs).toHaveLength(3000);
    expect(runs.every((r) => r.details.samples?.length === 1)).toBe(true);
  });

  it.each([
    ['zip이 아닌 파일', Buffer.from('그냥 글'), 'zip 파일'],
    ['export.xml이 없는 zip', zip({ 'a.txt': 'x' }), 'export.xml이 없어요'],
    ['중간에 끊긴 xml', zip({ 'apple_health_export/export.xml': exportXml([RUN]).slice(0, -30) }), '끝까지'],
    ['경로 파일이 빠진 zip', zip({ 'apple_health_export/export.xml': exportXml([RUN]) }), '경로 파일'],
  ])('%s은 이유를 알린다', async (_name, file, message) => {
    await expect(readHealthExport(blob(file))).rejects.toThrow(message);
  });

  it('날짜의 시간대를 반영한다', () => {
    expect(parseHealthDate('2030-01-10 07:00:00 -0500')).toBe(Date.parse('2030-01-10T12:00:00Z'));
  });
});

describe('overlapping', () => {
  it('시간이 겹치는 기록만 고른다', async () => {
    const runs = await readHealthExport(
      blob(
        exportZip([
          { start: '2030-01-10 07:00:00', end: '2030-01-10 07:30:00', minutes: 30, km: 5 },
          { start: '2030-01-10 07:10:00', end: '2030-01-10 07:20:00', minutes: 10, km: 1, source: '시계' },
          { start: '2030-01-10 07:30:00', end: '2030-01-10 07:40:00', minutes: 10, km: 1 },
        ]),
      ),
    );
    expect(overlapping(runs)).toEqual([runs[0]!.startedAt, runs[1]!.startedAt]);
  });
});
