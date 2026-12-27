import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error';
import { describe, expect, it } from 'vitest';
import { saveErrorMessage } from './save-error';

describe('saveErrorMessage', () => {
  it('옛 화면이 새 서버에 저장을 요청한 실패면 다시 열라고 안내한다', () => {
    expect(saveErrorMessage(new UnrecognizedActionError('Server Action "x" was not found on the server.'))).toContain('새 버전');
  });

  it('그 밖의 실패는 네트워크 안내를 그대로 둔다', () => {
    expect(saveErrorMessage(new TypeError('Failed to fetch'))).toContain('네트워크');
  });
});
