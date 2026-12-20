// 파괴적 마이그레이션 검사: drop/rename SQL은 "선행 배포 PR 번호" 표시가 없으면 위반이다(ADR 0003).
// 쓰는 곳: rules.ts → run.ts(CI `verify`). 이유: 마이그레이션은 앱 배포보다 먼저 돌 수 있어서, 앱이 아직 쓰는 열·테이블을 지우면 운영이 깨진다.
// 표시 형식: 파일 안 SQL 주석 한 줄 `-- 선행 배포: #123`(앱이 그 열·테이블을 안 쓰게 한 PR 번호).
// 기준: 파일명 버전이 BASELINE 이상인 새 파일만 본다. 그 전 이력(drop 4건·rename 다수)은 이미 적용돼 소급하지 않는다.
import type { Violation } from './types';

const RULE = 'destructive-migration';
/** 이 버전(파일명 앞 14자리) 미만 마이그레이션은 검사하지 않는다. */
export const BASELINE = '20261220000000';
const PATH = /^supabase\/migrations\/(\d{14})_[^/]*\.sql$/;
const MARKER = /--[^\n]*선행 배포:\s*#\d+/;
// drop: 앱이 읽을 수 있는 것(표·열·뷰·함수·스키마·타입). rename: 표·열·뷰 이름(constraint·index·trigger 이름은 앱이 안 쓴다).
const DESTRUCTIVE =
  /\b(?:drop\s+(?:table|column|view|materialized\s+view|function|schema|type)|alter\s+(?:table|view|materialized\s+view)\b[^;]*?\brename\s+(?:column\b|to\b)|truncate\b)/i;

/** SQL 주석과 문자열 내용을 공백으로 가린다(줄 수·위치 유지). */
function maskSql(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/--[^\n]*/g, (m) => ' '.repeat(m.length))
    .replace(/'(?:[^']|'')*'/g, (m) => m.replace(/[^\n]/g, ' '));
}

/** 새 마이그레이션 파일에서 표시 없는 파괴적 SQL을 찾는다. */
export function checkDestructiveMigration(file: string, text: string): Violation[] {
  const m = PATH.exec(file);
  if (!m || m[1]! < BASELINE || MARKER.test(text)) return [];
  const masked = maskSql(text);
  const hit = DESTRUCTIVE.exec(masked);
  if (!hit) return [];
  return [
    {
      rule: RULE,
      file,
      line: masked.slice(0, hit.index).split('\n').length,
      message: `파괴적 SQL(\`${hit[0].replace(/\s+/g, ' ')}\`)인데 선행 배포 표시가 없어요. 앱이 안 쓰게 한 PR을 먼저 배포하고 \`-- 선행 배포: #PR번호\` 주석을 다세요(docs/adr/0003)`,
    },
  ];
}
