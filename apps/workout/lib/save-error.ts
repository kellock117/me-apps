/**
 * 운동 저장 요청이 예외로 끝났을 때 보여 줄 문구. `components/use-workout.ts`가 쓴다.
 * 주의: 새로 배포되면 열려 있던 옛 화면의 서버 액션은 서버가 알아보지 못한다. 네트워크 문제와 구분해야 한다.
 */
import { unstable_isUnrecognizedActionError } from 'next/navigation';

/** 저장 예외에 맞는 안내 문구. 두 경우 모두 기록은 기기에 남아 있다. */
export function saveErrorMessage(err: unknown): string {
  return unstable_isUnrecognizedActionError(err)
    ? '앱이 새 버전으로 바뀌었어요. 앱을 완전히 껐다 다시 열고 저장해 주세요. 기록은 이 기기에 그대로 남아 있어요.'
    : '네트워크가 불안정해요. 잠시 뒤 다시 눌러 주세요. 기록은 이 기기에 그대로 남아 있어요.';
}
