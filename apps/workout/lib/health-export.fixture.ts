/**
 * 시험용 export.zip을 지어낸 값으로 만든다(단위 테스트와 E2E가 같이 쓴다). 실제 기록이 아니다.
 * 경로 좌표는 공원 주변의 임의 값이다. node에서만 쓴다(node:zlib).
 */
import { deflateRawSync } from 'node:zlib';

export interface FixtureRun {
  /** "2030-01-10 07:00:00" (+0900) */
  start: string;
  end: string;
  minutes: number;
  km?: number;
  source?: string;
  route?: boolean;
}

const at = (t: string) => `${t} +0900`;

export function exportXml(runs: FixtureRun[], extra = ''): string {
  const records = runs
    .filter((r) => r.km !== undefined)
    .map(
      (r) =>
        ` <Record type="HKQuantityTypeIdentifierDistanceWalkingRunning" sourceName="${r.source ?? '시험 기기'}" unit="km" startDate="${at(r.start)}" endDate="${at(r.end)}" value="${r.km}"/>`,
    );
  const workouts = runs.map((r, i) =>
    [
      ` <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="${r.minutes}" durationUnit="min" sourceName="${r.source ?? '시험 기기'}" device="&lt;&lt;HKDevice&gt;, model:iPhone>" startDate="${at(r.start)}" endDate="${at(r.end)}">`,
      `  <MetadataEntry key="HKIndoorWorkout" value="0"/>`,
      r.route ? `  <MetadataEntry key="HKElevationAscended" value="1500 cm"/>` : '',
      r.route ? `  <MetadataEntry key="HKWeatherTemperature" value="68 degF"/>` : '',
      r.route ? `  <MetadataEntry key="HKWeatherHumidity" value="5500 %"/>` : '',
      `  <WorkoutEvent type="HKWorkoutEventTypePause" date="${at(r.end)}"/>`,
      `  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="200" unit="kcal"/>`,
      r.km === undefined ? '' : `  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" sum="${r.km}" unit="km"/>`,
      r.route
        ? `  <WorkoutRoute sourceName="x">\n   <MetadataEntry key="HKMetadataKeySyncVersion" value="2"/>\n   <FileReference path="/workout-routes/route_${i}.gpx"/>\n  </WorkoutRoute>`
        : '',
      ` </Workout>`,
    ]
      .filter(Boolean)
      .join('\n'),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE HealthData [',
    '<!ELEMENT HealthData (Record|Workout)*>',
    '<!ATTLIST Workout duration CDATA #IMPLIED>',
    ']>',
    '<HealthData locale="ko_KR">',
    ' <ExportDate value="2030-02-01 00:00:00 +0900"/>',
    ...records,
    extra,
    ...workouts,
    '</HealthData>',
    '',
  ].join('\n');
}

export const gpx = (start: string): string => {
  const t = Date.parse(`${start.replace(' ', 'T')}+09:00`);
  const point = (lat: number, lon: number, sec: number) =>
    `<trkpt lon="${lon}" lat="${lat}"><ele>10.5</ele><time>${new Date(t + sec * 1000).toISOString()}</time><extensions><speed>2.7</speed></extensions></trkpt>`;
  return `<?xml version="1.0"?><gpx><trk><trkseg>\n${point(37.5283, 126.9186, 0)}\n${point(37.5256, 126.9176, 60)}\n</trkseg></trk></gpx>`;
};

/** 파일 이름 → 내용으로 zip을 만든다(deflate). CRC는 읽는 쪽이 보지 않아 0이다. */
export function zip(files: Record<string, string>): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const packed = deflateRawSync(data);
    const nameBytes = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBytes.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(packed.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(nameBytes.length, 28);
    dir.writeUInt32LE(offset, 42);
    local.push(head, nameBytes, packed);
    central.push(dir, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const dirBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dirBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dirBytes, end]);
}

export function exportZip(runs: FixtureRun[]): Buffer {
  const files: Record<string, string> = { 'apple_health_export/export.xml': exportXml(runs) };
  runs.forEach((r, i) => {
    if (r.route) files[`apple_health_export/workout-routes/route_${i}.gpx`] = gpx(r.start);
  });
  return zip(files);
}
