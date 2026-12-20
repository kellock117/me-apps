import { describe, expect, it } from 'vitest';
import {
  canDeleteMeeting,
  canFinishMeeting,
  canRecordMeeting,
  meetingDateError,
  nextMeetingDateError,
  neighborDates,
  RECORD_NOT_YET_MESSAGE,
} from './meeting-rules';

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

describe('neighborDates: 앞·뒤 모임 날짜', () => {
  const a = { id: 'a', number: 1, date: '2026-10-03' };
  const b = { id: 'b', number: 2, date: '2026-11-07' };
  const c = { id: 'c', number: 3, date: '2026-12-05' };
  const list = [a, b, c];

  it('가운데 모임은 앞뒤 날짜를 둘 다 가진다', () => {
    expect(neighborDates(list, 'b')).toEqual({ prev: '2026-10-03', next: '2026-12-05' });
  });

  it('첫 모임은 앞이 없고 마지막 모임은 뒤가 없다', () => {
    expect(neighborDates(list, 'a')).toEqual({ prev: null, next: '2026-11-07' });
    expect(neighborDates(list, 'c')).toEqual({ prev: '2026-11-07', next: null });
  });

  it('배열 순서와 상관없이 회차 번호로 앞뒤를 정한다', () => {
    expect(neighborDates([c, a, b], 'b')).toEqual({ prev: '2026-10-03', next: '2026-12-05' });
  });

  it('없는 모임이면 둘 다 없다', () => {
    expect(neighborDates(list, 'x')).toEqual({ prev: null, next: null });
  });
});

describe('meetingDateError: 일정 바꾸기 날짜 규칙', () => {
  const today = '2026-12-01';

  describe('현재(읽는 책의) 모임: 오늘 이후이고 앞 모임보다 늦어야 한다', () => {
    const base = { today, isCurrent: true, prev: '2026-11-07', next: null };

    it('오늘과 같은 날짜는 된다', () => {
      expect(meetingDateError({ ...base, date: '2026-12-01' })).toBeNull();
    });

    it('오늘 이후 날짜는 된다', () => {
      expect(meetingDateError({ ...base, date: '2026-12-19' })).toBeNull();
    });

    it('어제는 안 된다(이유를 돌려준다)', () => {
      expect(meetingDateError({ ...base, date: '2026-11-30' })).toContain('오늘');
    });

    it('앞 모임과 같은 날짜는 안 된다(앞 모임이 오늘 이후라도)', () => {
      expect(meetingDateError({ ...base, today: '2026-11-01', date: '2026-11-07' })).toContain('앞 모임');
    });

    it('앞 모임이 없는 첫 모임은 오늘 이후이기만 하면 된다', () => {
      expect(meetingDateError({ ...base, prev: null, date: '2026-12-02' })).toBeNull();
    });
  });

  describe('지난 모임: 앞뒤 모임 사이이기만 하면 된다', () => {
    const base = { today, isCurrent: false, prev: '2026-10-03', next: '2026-12-05' };

    it('사이 날짜는 되고, 오늘보다 이전이어도 된다', () => {
      expect(meetingDateError({ ...base, date: '2026-11-10' })).toBeNull();
    });

    it('앞 모임과 같거나 이르면 안 된다', () => {
      expect(meetingDateError({ ...base, date: '2026-10-03' })).toContain('앞 모임');
      expect(meetingDateError({ ...base, date: '2026-09-01' })).toContain('앞 모임');
    });

    it('뒤 모임과 같거나 늦으면 안 된다', () => {
      expect(meetingDateError({ ...base, date: '2026-12-05' })).toContain('뒤 모임');
      expect(meetingDateError({ ...base, date: '2026-12-30' })).toContain('뒤 모임');
    });

    it('첫 모임은 앞이 없어서 아주 이른 날짜도 된다', () => {
      expect(meetingDateError({ ...base, prev: null, date: '2020-01-01' })).toBeNull();
    });

    it('뒤 모임이 없으면 오늘 이후여도 된다', () => {
      expect(meetingDateError({ ...base, next: null, date: '2027-03-01' })).toBeNull();
    });
  });
});

describe('canDeleteMeeting: 현재 모임은 지울 수 없다', () => {
  it('읽는 중인 책의 모임은 못 지운다', () => {
    expect(canDeleteMeeting('reading')).toBe(false);
  });

  it('끝난 책의 모임과 책 없는 모임은 지울 수 있다', () => {
    expect(canDeleteMeeting('done')).toBe(true);
    expect(canDeleteMeeting(undefined)).toBe(true);
    expect(canDeleteMeeting(null)).toBe(true);
  });
});

describe('nextMeetingDateError: 완료 뒤 새 모임 날짜', () => {
  const base = { today: '2026-12-10', finishingDate: '2026-12-05' };

  it('오늘 이후이고 끝나는 모임보다 늦으면 통과', () => {
    expect(nextMeetingDateError({ ...base, date: '2027-01-14' })).toBeNull();
    expect(nextMeetingDateError({ ...base, date: '2026-12-10' })).toBeNull();
  });

  it('오늘보다 이르면 거절', () => {
    expect(nextMeetingDateError({ ...base, date: '2026-12-09' })).toBe('지금 모임은 오늘 이후 날짜로만 바꿀 수 있어요');
  });

  it('끝나는 모임과 같거나 이르면 거절(모임 날짜가 오늘보다 늦은 경우)', () => {
    expect(nextMeetingDateError({ today: '2026-12-10', finishingDate: '2026-12-10', date: '2026-12-10' })).toBe(
      '앞 모임보다 늦은 날짜여야 해요',
    );
  });
});
