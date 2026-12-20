/**
 * 모임 기록·완료 규칙(순수 함수). 화면(버튼·차단 창)과 서버 액션이 같은 규칙을 쓴다.
 * 쓰는 곳: 관리자 모임 페이지, 기록하기 화면·저장 액션. 이후 일정 바꾸기·완료·선정 티켓도 여기에 규칙을 더한다(스펙 #79).
 * 날짜는 `YYYY-MM-DD` 문자열이고, 오늘은 호출하는 쪽이 Asia/Seoul 기준으로 넘긴다.
 */

/** 모임 날짜 전에 기록하기를 누르면 보여 주는 안내 */
export const RECORD_NOT_YET_MESSAGE = '아직 기록할 수 없어요. 모임 날짜가 되면 기록할 수 있어요.';

/** 기록하기(참석자 수정·완료)는 모임 날짜 당일부터 열린다. 지난 모임도 연다. */
export function canRecordMeeting(today: string, meetingDate: string): boolean {
  return today >= meetingDate;
}

/** `모임 완료`는 읽는 중인 책의 모임에서만 보인다. */
export function canFinishMeeting(bookStatus: string | null | undefined): boolean {
  return bookStatus === 'reading';
}

/** 현재 모임 = 읽는 중인 책의 모임. */
export function isCurrentMeeting(bookStatus: string | null | undefined): boolean {
  return bookStatus === 'reading';
}

/** 현재 모임은 지울 수 없다(읽는 책과 다음 모임이 항상 있어야 해서). 지난 모임만 지울 수 있다. */
export function canDeleteMeeting(bookStatus: string | null | undefined): boolean {
  return !isCurrentMeeting(bookStatus);
}

/** 회차 번호 기준으로 앞 모임과 뒤 모임의 날짜. 없으면 null. */
export function neighborDates(
  meetings: { id: string; number: number; date: string }[],
  id: string,
): { prev: string | null; next: string | null } {
  const me = meetings.find((m) => m.id === id);
  if (!me) return { prev: null, next: null };
  const before = meetings.filter((m) => m.number < me.number).sort((a, b) => b.number - a.number)[0];
  const after = meetings.filter((m) => m.number > me.number).sort((a, b) => a.number - b.number)[0];
  return { prev: before?.date ?? null, next: after?.date ?? null };
}

/**
 * 일정 바꾸기의 날짜 규칙. 어긋나면 이유(한국어 문장)를, 괜찮으면 null을 돌려준다.
 * - 현재 모임: 오늘 이후(오늘 포함)이고 앞 모임보다 늦어야 한다.
 * - 지난 모임: 앞 모임보다 늦고 뒤 모임보다 이르면 된다(오늘과 비교하지 않는다).
 */
export function meetingDateError(input: {
  today: string;
  date: string;
  isCurrent: boolean;
  prev: string | null;
  next: string | null;
}): string | null {
  const { today, date, isCurrent, prev, next } = input;
  if (isCurrent && date < today) return '지금 모임은 오늘 이후 날짜로만 바꿀 수 있어요';
  if (prev !== null && date <= prev) return '앞 모임보다 늦은 날짜여야 해요';
  if (!isCurrent && next !== null && date >= next) return '뒤 모임보다 이른 날짜여야 해요';
  return null;
}

/**
 * 모임 완료 뒤 정하는 새 모임(= 새 현재 모임)의 날짜 규칙. 오늘 이후이고 끝나는 모임보다 늦어야 한다.
 * 일정 바꾸기의 현재 모임 규칙과 같다(뒤 모임은 아직 없다).
 */
export function nextMeetingDateError(input: { today: string; date: string; finishingDate: string }): string | null {
  return meetingDateError({ today: input.today, date: input.date, isCurrent: true, prev: input.finishingDate, next: null });
}
