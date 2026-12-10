-- 모임 완료와 다음 책 선정을 한 트랜잭션으로 처리한다(#79, #81).
-- supabase-js(PostgREST)는 여러 문을 한 트랜잭션으로 묶을 수 없어서 Postgres 함수 하나로 만든다.
-- 서버는 db.rpc('book_finish_and_select', {...}) 한 번만 부른다. 함수 안의 예외는 전부 롤백된다.
create or replace function book_finish_and_select(
  p_prev_book_id uuid,      -- 끝나는 책(지금 읽는 책)
  p_book_id uuid,           -- 새로 선정할 책(위시리스트)
  p_selected_by uuid,       -- 선정자
  p_selection_reason text,  -- 선정 이유
  p_date date               -- 새 모임 날짜
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_status text;
  v_number int;
  v_meeting_id uuid;
begin
  if p_prev_book_id = p_book_id then
    raise exception '끝나는 책과 선정할 책이 같아요';
  end if;

  -- 이전 책을 잠근다. 동시에 같은 책을 완료하려는 다른 호출은 여기서 기다렸다가 reading이 아니라서 거절된다.
  select status into v_status from book_books where id = p_prev_book_id for update;
  if v_status is null then
    raise exception '끝나는 책을 찾을 수 없어요';
  end if;
  if v_status <> 'reading' then
    raise exception '읽는 중인 책만 끝낼 수 있어요(지금: %)', v_status;
  end if;

  -- 선정 책도 잠그고 위시인지 확인한다.
  select status into v_status from book_books where id = p_book_id for update;
  if v_status is null then
    raise exception '선정할 책을 찾을 수 없어요';
  end if;
  if v_status <> 'wishlist' then
    raise exception '위시리스트 책만 선정할 수 있어요(지금: %)', v_status;
  end if;

  update book_books set status = 'done' where id = p_prev_book_id;
  update book_books
    set status = 'reading', selected_by = p_selected_by, selection_reason = p_selection_reason
    where id = p_book_id;

  -- 회차는 가장 큰 번호 + 1. 동시 호출은 위의 잠금으로 이미 줄 서 있고, 겹쳐도 number unique가 막는다.
  select coalesce(max(number), 0) + 1 into v_number from book_meetings;
  insert into book_meetings (number, date, book_id)
    values (v_number, p_date, p_book_id)
    returning id into v_meeting_id;

  return v_meeting_id;
end;
$$;

comment on function book_finish_and_select(uuid, uuid, uuid, text, date) is
  '[book] 모임 완료: 이전 책 done + 새 책 reading + 새 모임 생성을 한 트랜잭션으로. 새 모임 id를 돌려준다. service 키로만 실행';

-- 새 함수는 기본으로 public(= anon, authenticated 포함)에 실행 권한이 있다. service 키(service_role)만 남긴다.
revoke execute on function book_finish_and_select(uuid, uuid, uuid, text, date) from public, anon, authenticated;
grant execute on function book_finish_and_select(uuid, uuid, uuid, text, date) to service_role;
