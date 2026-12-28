import { describe, expect, it } from 'vitest';
import {
  calorie,
  dateText,
  entryId,
  filterHistory,
  kindsByDate,
  mergeHistory,
  monthCells,
  shiftMonth,
  summarizeStrength,
  type SavedSet,
  type StrengthRow,
} from './history';
import type { RunRow } from './runs';

const T = Date.parse('2030-01-10T07:00:00+09:00');

const run = (id: string, date: string, startedAt: number): RunRow => ({
  id,
  date,
  startedAt,
  durationSec: 600,
  distanceKm: 2,
  paceSec: 300,
  activeKcal: null,
  basalKcal: null,
  elevationM: null,
  hasRoute: false,
});

const set = (exercise: string, ord: number, setNo: number, from: number | null, to: number | null, reps = 10): SavedSet => ({
  exercise,
  ord,
  setNo,
  reps,
  unit: '회',
  startedAt: from === null ? null : T + from * 1000,
  endedAt: to === null ? null : T + to * 1000,
});

const workout = (id: string, over: Partial<StrengthRow> = {}): StrengthRow => ({
  id,
  part: 'upper',
  date: '2030-01-10',
  startedAt: T,
  endedAt: T + 300_000,
  finished: true,
  memo: null,
  sets: [],
  ...over,
});

describe('mergeHistory · filterHistory', () => {
  const all = mergeHistory(
    [run('r-old', '2030-01-09', T - 86_400_000), run('r-late', '2030-01-10', T + 1000)],
    [workout('no-time', { startedAt: null, endedAt: null, part: 'lower' }), workout('s')],
  );

  it('날짜·시작 시각 최신순이고, 시각 없는 기록은 같은 날짜의 뒤', () => {
    expect(all.map(entryId)).toEqual(['r-late', 's', 'no-time', 'r-old']);
  });

  it('필터 넷', () => {
    expect(filterHistory(all, 'all')).toHaveLength(4);
    expect(filterHistory(all, 'run').map(entryId)).toEqual(['r-late', 'r-old']);
    expect(filterHistory(all, 'upper').map(entryId)).toEqual(['s']);
    expect(filterHistory(all, 'lower').map(entryId)).toEqual(['no-time']);
  });
});

describe('summarizeStrength', () => {
  it('종목별 횟수, 총 시간, 휴식 합(겹친 휴식은 빼고). 목록에서 뺀 종목도 남는다', () => {
    const sm = summarizeStrength(
      workout('s', {
        sets: [
          set('템포 푸시업', 1, 1, 0, 30, 12),
          set('템포 푸시업', 1, 2, 90, 120, 10),
          set('데드버그', 2, 1, 110, 150, 8), // 앞 세트와 겹침
          set('데드버그', 2, 2, 170, 200, 8),
        ],
      }),
    );
    expect(sm.exercises.map((e) => [e.name, e.reps])).toEqual([
      ['템포 푸시업', [12, 10]],
      ['데드버그', [8, 8]],
    ]);
    expect(sm).toMatchObject({ setCount: 4, totalSec: 300, restSec: 80 });
  });

  it('시각이 없는 옛 기록은 총 시간·휴식이 null, 횟수는 남는다', () => {
    const sm = summarizeStrength(workout('s', { startedAt: null, endedAt: null, sets: [set('친업', 1, 1, null, null, 5)] }));
    expect(sm).toMatchObject({ setCount: 1, totalSec: null, restSec: null });
    expect(sm.exercises[0]!.reps).toEqual([5]);
  });
});

describe('calorie · dateText', () => {
  it('둘 다면 합, 하나면 그 이름, 없으면 -', () => {
    expect(calorie({ activeKcal: 200.4, basalKcal: 30.3 })).toEqual({ label: '총 칼로리', text: '231 kcal' });
    expect(calorie({ activeKcal: 200, basalKcal: null })).toEqual({ label: '활동 칼로리', text: '200 kcal' });
    expect(calorie({ activeKcal: null, basalKcal: 30 })).toEqual({ label: '기초 칼로리', text: '30 kcal' });
    expect(calorie({ activeKcal: null, basalKcal: null })).toEqual({ label: '칼로리', text: '-' });
  });

  it('날짜에 요일을 붙인다', () => {
    expect(dateText('2026-11-09')).toBe('2026.11.09 (월)');
  });
});

describe('달력', () => {
  it('날짜마다 종류를 러닝·상체·하체 순으로 한 번씩', () => {
    const map = kindsByDate(
      mergeHistory([run('a', '2030-01-10', T), run('b', '2030-01-10', T + 1000)], [workout('l', { part: 'lower' }), workout('u')]),
    );
    expect([...map]).toEqual([['2030-01-10', ['run', 'upper', 'lower']]]);
  });

  it('저장된 날짜를 따른다(새벽 2시에 시작해 전날로 저장된 기록은 전날)', () => {
    const map = kindsByDate(mergeHistory([run('a', '2030-01-09', Date.parse('2030-01-10T02:00:00+09:00'))], []));
    expect([...map.keys()]).toEqual(['2030-01-09']);
  });

  it('한 달 칸: 1일의 요일만큼 빈칸, 윤년 2월', () => {
    const cells = monthCells('2032-02'); // 1일이 일요일
    expect(cells[0]).toBe('2032-02-01');
    expect(cells).toHaveLength(29);
    expect(monthCells('2030-01').slice(0, 3)).toEqual([null, null, '2030-01-01']); // 화요일
  });

  it('달 옮기기는 해를 넘는다', () => {
    expect(shiftMonth('2030-01', -1)).toBe('2029-12');
    expect(shiftMonth('2029-12', 1)).toBe('2030-01');
  });
});
