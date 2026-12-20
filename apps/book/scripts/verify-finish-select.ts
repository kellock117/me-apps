/**
 * DB 함수 book_finish_and_select(모임 완료 + 다음 책 선정 + 새 모임 생성)를 로컬 DB에서 실제로 돌려 확인한다(#81).
 * CI에는 넣지 않는다(CI에 Supabase DB가 없다). 로컬 `npx supabase start && npx supabase db reset` 뒤에 돌린다.
 *
 *   pnpm --filter book verify:finish-select
 *
 * 확인하는 것:
 *   1. 정상 호출: 이전 책 done, 선정 책 reading(선정자·이유 반영), 새 모임이 max+1 번호·날짜로 생기고 id가 돌아온다.
 *   2. 중간 실패 롤백: 날짜가 null이면 모임 insert에서 실패한다. 그때 이전 책은 reading, 선정 책은 wishlist로 남고 모임은 안 생긴다.
 *   3. 거절: 읽는 책이 아닌 책을 끝내려 할 때, 위시가 아닌 책을 선정하려 할 때(예외 + 아무것도 안 바뀜).
 *   4. 권한: anon 키로는 실행할 수 없다(SUPABASE_ANON_KEY가 있을 때만. 없으면 건너뛴다고 출력한다).
 *
 * - 고정 id(ffffffff-…)의 시험 책 3권과 그 책의 모임만 만들고 지운다. 다른 데이터는 건드리지 않는다.
 * - 시작할 때 이 id의 옛 흔적을 지우고 다시 만들므로 몇 번 돌려도 같은 결과(멱등)다. 끝나면 정리한다.
 * - 로컬 주소(localhost·127.0.0.1)가 아니면 멈춘다. 운영 DB에서 돌리지 않기 위해서다.
 * - 하나라도 틀리면 종료 코드 1.
 */
import { createClient } from '@supabase/supabase-js';
import { addDays, todayInSeoul } from '@me/core/date';

const PREV = 'ffffffff-0000-4000-8000-000000000001'; // 읽는 중이던 책
const NEXT = 'ffffffff-0000-4000-8000-000000000002'; // 위시 책(선정 대상)
const DONE = 'ffffffff-0000-4000-8000-000000000003'; // 이미 끝난 책(거절 시험용)
const IDS = [PREV, NEXT, DONE];
const RPC = 'book_finish_and_select';

let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY가 .env.local에 없어요');
  const host = new URL(url).hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') throw new Error(`로컬 DB가 아니에요(${host}). 로컬에서만 돌려요`);
  const opts = { auth: { persistSession: false, autoRefreshToken: false } };
  const db = createClient(url, key, opts);

  const { data: members, error: mErr } = await db.from('book_members').select('id').eq('status', 'active').order('rotation_order').limit(1);
  if (mErr) throw mErr;
  const memberId = members?.[0]?.id;
  if (!memberId) throw new Error('활동 멤버가 없어요. 먼저 `npx supabase db reset`으로 seed.sql을 적용하세요');

  const must = (r: { error: { message: string } | null }, what: string) => {
    if (r.error) throw new Error(`${what}: ${r.error.message}`);
  };
  const reset = async () => {
    must(await db.from('book_meetings').delete().in('book_id', IDS), '시험 모임 지우기');
    must(await db.from('book_books').delete().in('id', IDS), '시험 책 지우기');
    must(
      await db.from('book_books').insert([
        { id: PREV, title: '[함수 시험] 이전 책', authors: ['시험'], status: 'reading' },
        { id: NEXT, title: '[함수 시험] 선정 책', authors: ['시험'], status: 'wishlist' },
        { id: DONE, title: '[함수 시험] 끝난 책', authors: ['시험'], status: 'done' },
      ]),
      '시험 책 만들기',
    );
  };
  const state = async () => {
    const { data: books } = await db.from('book_books').select('id,status,selected_by,selection_reason').in('id', IDS);
    const { data: meetings } = await db.from('book_meetings').select('id,number,date,book_id').in('book_id', IDS);
    const st = (id: string) => books?.find((b) => b.id === id);
    return { st, meetings: meetings ?? [] };
  };
  const maxNumber = async () => {
    const { data } = await db.from('book_meetings').select('number').order('number', { ascending: false }).limit(1);
    return data?.[0]?.number ?? 0;
  };
  const date = addDays(todayInSeoul(new Date()), 14);

  try {
    // 1. 정상 호출
    await reset();
    const before = await maxNumber();
    const ok = await db.rpc(RPC, {
      p_prev_book_id: PREV,
      p_book_id: NEXT,
      p_selected_by: memberId,
      p_selection_reason: '시험 이유',
      p_date: date,
    });
    check('정상 호출이 성공하고 새 모임 id를 돌려준다', !ok.error && typeof ok.data === 'string', ok.error?.message ?? String(ok.data));
    let s = await state();
    check('이전 책이 done', s.st(PREV)?.status === 'done');
    check(
      '선정 책이 reading + 선정자·이유',
      s.st(NEXT)?.status === 'reading' && s.st(NEXT)?.selected_by === memberId && s.st(NEXT)?.selection_reason === '시험 이유',
    );
    const m = s.meetings.find((x) => x.book_id === NEXT);
    check(
      '새 모임이 max+1 번호·날짜로 생기고 돌아온 id와 같다',
      m?.number === before + 1 && m?.date === date && m?.id === ok.data,
      `번호 ${m?.number}(기대 ${before + 1})`,
    );

    // 2. 중간 실패 롤백: 날짜 null → 책을 바꾼 뒤 모임 insert에서 not-null 위반
    await reset();
    const bad = await db.rpc(RPC, {
      p_prev_book_id: PREV,
      p_book_id: NEXT,
      p_selected_by: memberId,
      p_selection_reason: '',
      p_date: null as unknown as string,
    });
    s = await state();
    check('날짜가 없으면 실패한다', !!bad.error, bad.error?.message);
    check('실패하면 이전 책이 reading으로 남는다', s.st(PREV)?.status === 'reading');
    check('실패하면 선정 책이 wishlist로 남는다(선정자 없음)', s.st(NEXT)?.status === 'wishlist' && s.st(NEXT)?.selected_by === null);
    check('실패하면 새 모임이 생기지 않는다', s.meetings.length === 0);

    // 3. 거절: 읽는 책이 아닌 책을 끝내려 할 때(done), 위시가 아닌 책을 선정할 때(done)
    await reset();
    const notReading = await db.rpc(RPC, {
      p_prev_book_id: DONE,
      p_book_id: NEXT,
      p_selected_by: memberId,
      p_selection_reason: '',
      p_date: date,
    });
    check('읽는 책이 아니면 거절한다', !!notReading.error && /읽는 중인 책만/.test(notReading.error.message), notReading.error?.message);
    const notWish = await db.rpc(RPC, {
      p_prev_book_id: PREV,
      p_book_id: DONE,
      p_selected_by: memberId,
      p_selection_reason: '',
      p_date: date,
    });
    check('위시가 아닌 책 선정은 거절한다', !!notWish.error && /위시리스트 책만/.test(notWish.error.message), notWish.error?.message);
    s = await state();
    check('거절되면 아무것도 안 바뀐다', s.st(PREV)?.status === 'reading' && s.st(NEXT)?.status === 'wishlist' && s.meetings.length === 0);

    // 한 번 끝낸 책을 다시 끝내려는 중복 호출(두 번 누름)도 거절된다
    await reset();
    await db.rpc(RPC, { p_prev_book_id: PREV, p_book_id: NEXT, p_selected_by: memberId, p_selection_reason: '', p_date: date });
    const dup = await db.rpc(RPC, { p_prev_book_id: PREV, p_book_id: NEXT, p_selected_by: memberId, p_selection_reason: '', p_date: date });
    s = await state();
    check('같은 요청을 한 번 더 보내면 거절되고 모임은 하나뿐이다', !!dup.error && s.meetings.length === 1, dup.error?.message);

    // 4. 권한
    const anonKey = process.env.SUPABASE_ANON_KEY;
    if (anonKey) {
      await reset();
      const anon = createClient(url, anonKey, opts);
      const r = await anon.rpc(RPC, {
        p_prev_book_id: PREV,
        p_book_id: NEXT,
        p_selected_by: memberId,
        p_selection_reason: '',
        p_date: date,
      });
      s = await state();
      check('anon 키로는 실행할 수 없다', !!r.error && s.st(PREV)?.status === 'reading', r.error?.message);
    } else {
      console.log('- anon 권한 시험은 건너뜀: SUPABASE_ANON_KEY를 환경 변수로 주면 확인한다 [미확인]');
    }
  } finally {
    await db.from('book_meetings').delete().in('book_id', IDS);
    await db.from('book_books').delete().in('id', IDS);
  }
  console.log(failures ? `\n실패 ${failures}건` : '\n모두 통과');
  if (failures) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
