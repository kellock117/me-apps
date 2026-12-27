/**
 * 백업 복원 리허설 도구. 주 1회 워크플로(.github/workflows/restore-rehearsal.yml)가 단계별로 부른다.
 *
 *   pnpm --filter book rehearsal prepare <폴더>   # 시험 데이터로 백업 3종 + 기대 행 수(expected.json)를 만든다
 *   pnpm --filter book rehearsal wipe             # 백업 대상 표의 행을 모두 지운다(빈 DB 만들기)
 *   pnpm --filter book rehearsal verify <폴더> [기대파일]  # 지금 DB의 행 수가 expected.json(또는 지정한 파일)과 같은지 본다. 다르면 종료 코드 1
 *
 * 만드는 파일(<폴더>):
 *   good.json      지금 DB를 exportAll로 뽑은 정상 백업
 *   legacy.json    같은 내용을 옛 형식으로 바꾼 것: 접두사 없는 옛 테이블 이름, one_liner 열, place·questions 열, 나중에 생긴 표 없음
 *   tampered.json  정상 백업에서 행 일부를 일부러 뺀 것. 복원하면 verify가 반드시 실패해야 한다
 *   expected.json  원본 행 수
 *   expected-legacy.json  옛 형식 백업을 복원했을 때의 기대 행 수(나중에 생긴 표는 0)
 *
 * 복원 자체는 실제 복원 스크립트(`pnpm --filter book restore`)를 그대로 쓴다. 리허설이 검증하려는 대상이 그 경로이기 때문이다.
 * 주의: wipe는 행을 지운다. 로컬 주소(localhost·127.0.0.1)가 아니면 어떤 명령도 멈춘다. 운영 DB를 건드리지 않기 위해서다.
 * 대상은 .env.local(또는 환경 변수)의 SUPABASE_URL / SUPABASE_SECRET_KEY. 설명: docs/features/restore-rehearsal.md
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { countAll, exportAll, type Backup } from '@me/core/backup';
import { ALL_BACKUP_TABLES, LEGACY_TABLE_RENAMES } from '@me/core/backup-tables';

/** 접두사가 붙기 전 옛 이름으로 되돌린다(새 이름 → 옛 이름). */
const OLD_NAME_OF = Object.fromEntries(Object.entries(LEGACY_TABLE_RENAMES).map(([old, now]) => [now, old]));
/** 옛 백업에는 없던(나중에 생긴) 표. 옛 형식 백업에서 뺀다. */
const LATER_TABLES = ['book_quotes', 'book_reading_progress', 'book_notice_dismissals', 'workout_sessions', 'workout_sets', 'workout_runs'];

function connect() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY가 필요해요');
  const host = new URL(url).hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') throw new Error(`로컬 DB가 아니에요(${host}). 리허설은 로컬에서만 돌려요`);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** seed:dev가 안 넣는 표(참석자, 관심, 운동 기록, 숨김 기록)에 시험 행을 넣어 "0 = 0"으로 통과하는 빈 비교를 막는다. 고정 id라 몇 번 돌려도 같다. */
async function addRehearsalRows(db: ReturnType<typeof connect>) {
  const sessionId = '99999999-9999-4999-8999-999999999999';
  const { data: member, error: me } = await db.from('book_members').select('id').limit(1).single();
  if (me) throw new Error(`멤버를 못 읽었어요(seed.sql이 들어갔는지 확인): ${me.message}`);
  const { data: meeting, error: mge } = await db.from('book_meetings').select('id').limit(1).single();
  const { data: book, error: bke } = await db.from('book_books').select('id').limit(1).single();
  if (mge || bke) throw new Error(`모임·책을 못 읽었어요(seed:dev를 먼저 돌렸는지 확인): ${(mge ?? bke)?.message}`);
  const steps = [
    db.from('book_meeting_attendees').upsert({ meeting_id: meeting.id, member_id: member.id }, { onConflict: 'meeting_id,member_id' }),
    db.from('book_interests').upsert({ book_id: book.id, member_id: member.id }, { onConflict: 'book_id,member_id' }),
    db.from('workout_sessions').upsert({ id: sessionId, date: '2026-01-01', part: '시험' }, { onConflict: 'id' }),
    db
      .from('workout_runs')
      .upsert(
        { id: sessionId, source: 'import', date: '2026-01-01', started_at: '2026-01-01T00:00:00Z', duration_sec: 600 },
        { onConflict: 'id' },
      ),
    db.from('book_notice_dismissals').upsert({ member_id: member.id, key: `progress:${sessionId}:1` }, { onConflict: 'member_id,key' }),
  ];
  for (const r of await Promise.all(steps)) if (r.error) throw new Error(`시험 행 넣기 실패: ${r.error.message}`);
  const { error } = await db.from('workout_sets').upsert(
    [1, 2].map((set_no) => ({ session_id: sessionId, ord: 0, set_no, exercise: '시험 운동', unit: 'kg', reps: 10 })),
    { onConflict: 'session_id,ord,set_no' },
  );
  if (error) throw new Error(`시험 행 넣기 실패: ${error.message}`);
}

/** 정상 백업을 옛 형식으로 바꾼다. 새 구조의 열 이름·표 이름만 되돌리고 행 수는 그대로 둔다. */
function toLegacy(good: Backup): Backup {
  const tables: Backup['tables'] = {};
  for (const [name, rows] of Object.entries(good.tables)) {
    if (LATER_TABLES.includes(name)) continue;
    let out = rows;
    if (name === 'book_ratings') out = rows.map(({ review, ...rest }) => ({ ...rest, one_liner: review })); // 열 이름이 바뀌기 전
    if (name === 'book_meetings') out = rows.map((r) => ({ ...r, place: '옛 장소', questions: '옛 질문' })); // 나중에 지운 열이 있던 때
    tables[OLD_NAME_OF[name] ?? name] = out;
  }
  return { ...good, tables };
}

/** 정상 백업에서 평점 하나와 책 하나를 뺀다(어긋난 입력). 행이 하나도 없으면 리허설이 성립하지 않으므로 멈춘다. */
function tamper(good: Backup): Backup {
  const ratings = good.tables.book_ratings ?? [];
  if (ratings.length === 0) throw new Error('book_ratings가 비어 있어 어긋난 입력을 만들 수 없어요');
  return { ...good, tables: { ...good.tables, book_ratings: ratings.slice(0, -1) } };
}

async function prepare(dir: string) {
  const db = connect();
  await addRehearsalRows(db);
  const good = await exportAll(db, ALL_BACKUP_TABLES);
  const expected = Object.fromEntries(Object.entries(good.tables).map(([n, rows]) => [n, rows.length]));
  const empty = Object.entries(expected)
    .filter(([, n]) => n === 0)
    .map(([name]) => name);
  if (empty.length > 0) throw new Error(`원본에 행이 없는 표가 있어요(0 = 0 비교는 의미가 없다): ${empty.join(', ')}`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'good.json'), JSON.stringify(good));
  await writeFile(join(dir, 'legacy.json'), JSON.stringify(toLegacy(good)));
  await writeFile(join(dir, 'tampered.json'), JSON.stringify(tamper(good)));
  await writeFile(join(dir, 'expected.json'), JSON.stringify(expected, null, 2));
  // 옛 형식 백업에는 나중에 생긴 표가 없다. 그 표는 복원해도 0행이 맞다(원본과 같지 않은 게 정상).
  const legacyExpected = Object.fromEntries(Object.entries(expected).map(([n, c]) => [n, LATER_TABLES.includes(n) ? 0 : c]));
  await writeFile(join(dir, 'expected-legacy.json'), JSON.stringify(legacyExpected, null, 2));
  console.log('원본 행 수:', expected);
}

/** 외래 키가 막지 않게 자식 표부터(표 순서의 반대로) 지운다. */
async function wipe() {
  const db = connect();
  for (const { name, conflictKey } of [...ALL_BACKUP_TABLES].reverse()) {
    const col = conflictKey.split(',')[0]!;
    const { error } = await db.from(name).delete().not(col, 'is', null);
    if (error) throw new Error(`${name} 비우기 실패: ${error.message}`);
  }
  const left = Object.entries(await countAll(db, ALL_BACKUP_TABLES)).filter(([, n]) => n > 0);
  if (left.length > 0) throw new Error(`비우지 못한 표가 있어요: ${left.map(([t, n]) => `${t} ${n}`).join(', ')}`);
  console.log('백업 대상 표를 모두 비웠어요');
}

async function verify(dir: string, file = 'expected.json') {
  const db = connect();
  const expected: Record<string, number> = JSON.parse(await readFile(join(dir, file), 'utf8'));
  const actual = await countAll(db, ALL_BACKUP_TABLES);
  let bad = 0;
  for (const { name } of ALL_BACKUP_TABLES) {
    const want = expected[name];
    const same = want === actual[name];
    if (!same) bad++;
    console.log(`${same ? 'ok  ' : 'FAIL'} ${name.padEnd(24)} 원본 ${want ?? '?'} / 복원 ${actual[name]}`);
  }
  if (bad > 0) throw new Error(`행 수가 다른 표가 ${bad}개 있어요`);
  console.log('모든 표의 행 수가 원본과 같아요');
}

async function main() {
  const [cmd, dir] = process.argv.slice(2);
  if (cmd === 'wipe') return wipe();
  if ((cmd === 'prepare' || cmd === 'verify') && dir) return cmd === 'prepare' ? prepare(dir) : verify(dir, process.argv[4]);
  throw new Error('사용법: rehearsal prepare <폴더> | wipe | verify <폴더>');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
