import { describe, expect, it } from 'vitest';
import { workoutDate } from './calc';
import { closestRun, routeLatLngs, seoulTime, type MatchRun } from './runs';

const run = (distanceKm: number | null, time = '07:00', date = '2031-04-02'): MatchRun => {
  const startedAt = seoulTime(date, time)!;
  return { date: workoutDate(startedAt), startedAt, distanceKm };
};

describe('closestRun', () => {
  it('0.1km는 경계까지 같은 달리기다', () => {
    expect(closestRun(run(1.1), [run(1.0)])).not.toBeNull();
    expect(closestRun(run(3.2), [run(3.1)])).not.toBeNull();
    expect(closestRun(run(3.2), [run(3.3004)])).toBeNull();
    expect(closestRun(run(3.2), [run(3.09)])).toBeNull();
  });

  it('같은 날 여러 건이면 거리가 가장 가까운 하나, 거리 차이가 같으면 시각이 가까운 것', () => {
    const [far, near] = [run(5.08, '07:00'), run(5.02, '20:00')];
    expect(closestRun(run(5.0), [far, near])).toBe(near);
    const [evening, morning] = [run(5.05, '20:00'), run(4.95, '07:10')];
    expect(closestRun(run(5.0), [evening, morning])).toBe(morning);
  });

  it('날짜가 다르면 다른 달리기다(새벽 5시 전은 전날)', () => {
    expect(closestRun(run(5, '04:59'), [run(5, '07:00')])).toBeNull();
    expect(closestRun(run(5, '04:59'), [run(5, '23:00', '2031-04-01')])).not.toBeNull();
  });

  it('거리가 없는 기록은 어느 것과도 같지 않다', () => {
    expect(closestRun(run(null), [run(null)])).toBeNull();
    expect(closestRun(run(0.05), [run(null)])).toBeNull();
  });
});

describe('seoulTime', () => {
  it('서울 시각으로 읽고, 없는 날짜나 빈 값은 null', () => {
    expect(seoulTime('2031-04-02', '07:00')).toBe(Date.parse('2031-04-01T22:00:00Z'));
    expect(seoulTime('2031-02-30', '07:00')).toBeNull();
    expect(seoulTime('', '07:00')).toBeNull();
    expect(seoulTime('2031-04-02', '')).toBeNull();
  });
});

describe('routeLatLngs', () => {
  it('위도·경도만 남긴다(시간·고도·속도 제외)', () => {
    expect(
      routeLatLngs([
        [0, 37.5, 126.9, 10, 2.7],
        [null, 37.6, 127, null, null],
      ]),
    ).toEqual([
      [37.5, 126.9],
      [37.6, 127],
    ]);
  });
});
