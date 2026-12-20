'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { isAdmin } from '@/lib/auth/admin';
import { createBook, findDuplicate, readBookFields } from '@/lib/books/create';
import type { BookFormState } from '@/lib/books/form-state';
import { canFinishMeeting, canRecordMeeting, nextMeetingDateError, RECORD_NOT_YET_MESSAGE } from '@/lib/meeting-rules';
import { notifyMeetingChange } from '@/lib/push/notify';
import { finishExistingSchema, finishNewSchema } from '@/lib/validation/book';
import { todayInSeoul } from '@me/core/date';
import { createAdminClient } from '@me/core/server/supabase';

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');
const SAVE_FAILED = '저장하지 못했어요. 이전 책은 그대로 읽는 중이에요. 다시 해 주세요';

/**
 * 모임 완료 + 다음 책 선정(관리자만). 이전 책 done · 새 책 reading · 새 모임 생성은 DB 함수 한 번으로 묶는다(ADR-0005).
 * 실패하면 이전 책은 읽는 중으로 남고 입력값을 그대로 돌려 준다. 푸시는 성공한 뒤 트랜잭션 밖에서 보낸다.
 */
export async function finishAndSelect(_prev: BookFormState, formData: FormData): Promise<BookFormState> {
  // 첫 줄: 관리자만. 멤버 로그인 여부와 무관하다.
  if (!(await isAdmin())) redirect('/admin');

  const mode = str(formData.get('mode')) === 'new' ? 'new' : 'wishlist';
  const common = {
    meetingId: str(formData.get('meetingId')),
    selectedBy: str(formData.get('selectedBy')),
    reason: str(formData.get('reason')),
    date: str(formData.get('date')),
  };
  const values = { ...readBookFields(formData), ...common, bookId: str(formData.get('bookId')), mode };

  let bookId: string;
  let selectedBy: string;
  let reason: string | null;
  let date: string;
  let meetingId: string;
  let newBook: Parameters<typeof createBook>[1] | null = null;

  if (mode === 'wishlist') {
    const parsed = finishExistingSchema.safeParse(values);
    if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };
    ({ bookId, selectedBy, reason, date, meetingId } = parsed.data);
  } else {
    const parsed = finishNewSchema.safeParse(values);
    if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };
    const { selectedBy: s, reason: r, date: d, meetingId: m, ...book } = parsed.data;
    ({ selectedBy, reason, date, meetingId } = { selectedBy: s, reason: r, date: d, meetingId: m });
    newBook = book;
    bookId = '';
  }

  const db = createAdminClient();

  // 끝나는 모임과 그 책(읽는 중)을 확인한다. 날짜 규칙도 서버에서 한 번 더 건다.
  const { data: meeting } = await db.from('book_meetings').select('id,date,book_id').eq('id', meetingId).maybeSingle();
  if (!meeting?.book_id) return { errors: { form: ['끝낼 모임을 찾을 수 없어요'] }, values };
  const today = todayInSeoul(new Date());
  if (!canRecordMeeting(today, meeting.date)) return { errors: { form: [RECORD_NOT_YET_MESSAGE] }, values };
  const { data: prevBook } = await db.from('book_books').select('status').eq('id', meeting.book_id).maybeSingle();
  if (!canFinishMeeting(prevBook?.status)) return { errors: { form: ['읽는 중인 책의 모임에서만 완료할 수 있어요'] }, values };

  const dateError = nextMeetingDateError({ today, date, finishingDate: meeting.date });
  if (dateError) return { errors: { date: [dateError] }, values };

  const { data: member } = await db.from('book_members').select('id').eq('id', selectedBy).eq('status', 'active').maybeSingle();
  if (!member) return { errors: { selectedBy: ['활동 중인 멤버를 골라 주세요'] }, values };

  // 새 책 등록은 먼저 위시 책으로 저장한 뒤 같은 DB 함수에 넘긴다.
  let createdHere = false;
  if (newBook) {
    const duplicate = await findDuplicate(db, newBook.isbn13, selectedBy);
    if (duplicate) return { duplicate, values };
    const res = await createBook(db, newBook, {
      status: 'wishlist',
      selected_by: null,
      selection_reason: null,
      recommended_by: null,
      recommend_reason: null,
    });
    if (!res.ok) return { errors: { form: ['책을 저장하지 못했어요. 잠시 뒤에 다시 해 주세요'] }, values };
    bookId = res.id;
    createdHere = true;
  }

  const { data: newMeetingId, error } = await db.rpc('book_finish_and_select', {
    p_prev_book_id: meeting.book_id,
    p_book_id: bookId,
    p_selected_by: selectedBy,
    p_selection_reason: reason as string,
    p_date: date,
  });
  if (error || !newMeetingId) {
    // 방금 만든 위시 책은 지워 다음 시도에서 중복으로 걸리지 않게 한다. 기존 위시 책은 건드리지 않는다.
    if (createdHere) await db.from('book_books').delete().eq('id', bookId);
    return { errors: { form: [SAVE_FAILED] }, values };
  }

  await notifyMeetingChange({ type: 'meeting-new', meetingId: newMeetingId });
  revalidatePath('/', 'layout');
  redirect('/?toast=selected');
}
