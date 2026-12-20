// 저장소 검사 규칙 목록. 규칙을 더하려면 "경로 + 텍스트 → 위반 목록" 순수 함수를 만들어 아래 RULES에 한 줄 더한다.
// 쓰는 곳: run.ts. 각 규칙은 자기가 볼 파일이 아니면 빈 목록을 돌려준다.
import { checkDestructiveMigration } from './destructive-migration';
import { checkServerActionGuards } from './server-action-guard';
import type { Violation } from './types';

export type Rule = (file: string, text: string) => Violation[];

export const RULES: readonly Rule[] = [checkServerActionGuards, checkDestructiveMigration];

/** 파일 하나에 모든 규칙을 적용한다. */
export function checkFile(file: string, text: string): Violation[] {
  return RULES.flatMap((rule) => rule(file, text));
}
