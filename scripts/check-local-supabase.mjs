// 로컬 Supabase 확인: 마이그레이션과 시험 데이터(seed:dev)가 실제로 들어갔는지 행 수로 본다.
// 쓰는 곳: .github/actions/local-supabase/action.yml 의 마지막 확인 단계. 로컬에서도 `SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/check-local-supabase.mjs`.
// 확인하는 것: (1) 마이그레이션이 만든 표가 있다(book_*, workout_*) (2) seed.sql 멤버와 seed:dev 시험 데이터가 들어 있다.
// 주의: 로컬 주소(localhost·127.0.0.1)가 아니면 멈춘다. 읽기만 한다.
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY가 필요해요');
const host = new URL(url).hostname;
if (host !== 'localhost' && host !== '127.0.0.1') throw new Error(`로컬 DB가 아니에요(${host})`);

// [표, 최소 행 수]. 0이면 "표가 있다"만 본다(마이그레이션 확인). seed:dev는 책 5권·모임·평점·문장·진도를 넣는다.
const EXPECT = [
  ['book_members', 1],
  ['book_books', 5],
  ['book_meetings', 1],
  ['book_ratings', 1],
  ['book_quotes', 1],
  ['book_reading_progress', 1],
  ['workout_sessions', 0],
  ['workout_sets', 0],
];

let failed = false;
for (const [table, min] of EXPECT) {
  // HEAD + count=exact: 행은 안 받고 개수만 Content-Range로 받는다
  const res = await fetch(`${url}/rest/v1/${table}?select=*`, {
    method: 'HEAD',
    headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact' },
  });
  const range = res.headers.get('content-range') ?? '';
  const count = Number(range.split('/')[1]);
  const ok = res.ok && Number.isFinite(count) && count >= min;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${table}: ${Number.isFinite(count) ? count : '?'}행 (최소 ${min}, HTTP ${res.status})`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
console.log('로컬 Supabase 확인 통과');
