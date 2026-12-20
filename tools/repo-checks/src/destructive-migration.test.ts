// 파괴적 마이그레이션 검사 테스트: 걸리는 것 / 통과하는 것을 작은 SQL 예시로 고정한다.
import { expect, test } from 'vitest';

import { BASELINE, checkDestructiveMigration } from './destructive-migration';

const NEW = `supabase/migrations/${BASELINE}_x.sql`;

test.each([
  'alter table book_meetings drop column place;',
  'drop table book_old;',
  'DROP VIEW if exists book_v;',
  'drop function book_fn(int);',
  'alter table book_a rename to book_b;',
  'alter table book_a\n  rename column x to y;',
  'truncate book_a;',
])('표시 없는 파괴적 SQL은 위반이다: %s', (sql) => {
  const v = checkDestructiveMigration(NEW, sql);
  expect(v).toHaveLength(1);
  expect(v[0]).toMatchObject({ rule: 'destructive-migration', file: NEW });
});

test('위반 줄 번호는 SQL이 있는 줄이다', () => {
  expect(checkDestructiveMigration(NEW, '-- a\n\nalter table t drop column c;')[0]?.line).toBe(3);
});

test('선행 배포 표시가 있으면 통과한다', () => {
  expect(checkDestructiveMigration(NEW, '-- 선행 배포: #123\nalter table t drop column c;')).toEqual([]);
});

test('번호 없는 표시는 인정하지 않는다', () => {
  expect(checkDestructiveMigration(NEW, '-- 선행 배포: 나중에\ndrop table t;')).toHaveLength(1);
});

test('안전한 변경은 통과한다', () => {
  const sql = `create table book_x (id int);
alter table book_x add column y text;
alter table book_x rename constraint a to b;
alter index i rename to j;
create or replace function f() returns int as $$ select 1 $$ language sql;`;
  expect(checkDestructiveMigration(NEW, sql)).toEqual([]);
});

test('주석과 문자열 속 drop은 무시한다', () => {
  const sql = `-- drop table x;
/* alter table a rename to b */
comment on table t is 'drop column 금지';`;
  expect(checkDestructiveMigration(NEW, sql)).toEqual([]);
});

test('기준 이전 파일과 마이그레이션이 아닌 파일은 보지 않는다', () => {
  const sql = 'drop table t;';
  expect(checkDestructiveMigration('supabase/migrations/20261210000000_old.sql', sql)).toEqual([]);
  expect(checkDestructiveMigration('supabase/seed.sql', sql)).toEqual([]);
});
