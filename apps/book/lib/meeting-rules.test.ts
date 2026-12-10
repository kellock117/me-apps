import { describe, expect, it } from 'vitest';
import { canFinishMeeting, canRecordMeeting, RECORD_NOT_YET_MESSAGE } from './meeting-rules';

describe('canRecordMeeting: 기록하기는 모임 날짜 당일부터', () => {
  it('오늘이 모임 날짜보다 이르면 못 한다(하루 전도)', () => {
    expect(canRecordMeeting('2026-12-04', '2026-12-05')).toBe(false);
    expect(canRecordMeeting('2026-11-01', '2026-12-05')).toBe(false);
  });

  it('모임 날짜 당일이면 한다', () => {
    expect(canRecordMeeting('2026-12-05', '2026-12-05')).toBe(true);
  });

  it('지난 모임도 한다', () => {
    expect(canRecordMeeting('2026-12-06', '2026-12-05')).toBe(true);
    expect(canRecordMeeting('2027-01-01', '2026-12-05')).toBe(true);
  });

  it('월·연 경계에서도 날짜 문자열 순서대로 비교한다', () => {
    expect(canRecordMeeting('2026-12-31', '2027-01-01')).toBe(false);
    expect(canRecordMeeting('2027-01-01', '2026-12-31')).toBe(true);
  });

  it('차단 문구가 비어 있지 않다', () => {
    expect(RECORD_NOT_YET_MESSAGE).toContain('아직 기록할 수 없어요');
  });
});

describe('canFinishMeeting: 모임 완료는 읽는 책의 모임에서만', () => {
  it('읽는 중인 책이면 보인다', () => {
    expect(canFinishMeeting('reading')).toBe(true);
  });

  it('끝난 책·위시 책·책 없는 모임에서는 안 보인다', () => {
    expect(canFinishMeeting('done')).toBe(false);
    expect(canFinishMeeting('wishlist')).toBe(false);
    expect(canFinishMeeting(undefined)).toBe(false);
    expect(canFinishMeeting(null)).toBe(false);
  });
});
