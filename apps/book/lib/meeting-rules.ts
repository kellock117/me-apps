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
