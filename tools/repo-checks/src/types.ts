// 저장소 검사 공용 타입. 규칙은 "파일 경로 + 텍스트 → 위반 목록"인 순수 함수로 만든다(디스크·git을 읽지 않는다).

/** 규칙 하나가 찾아낸 위반. 실행기가 `파일:줄 [규칙] 메시지`로 출력한다. */
export type Violation = {
  /** 규칙 이름(예: 'server-action-guard') */
  rule: string;
  /** 저장소 루트 기준 경로(슬래시) */
  file: string;
  /** 1부터 세는 줄 번호 */
  line: number;
  message: string;
};
