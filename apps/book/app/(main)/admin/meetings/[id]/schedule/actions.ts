'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { isAdmin } from '@/lib/auth/admin';
import { isCurrentMeeting, meetingDateError, neighborDates } from '@/lib/meeting-rules';
import { notifyMeetingChange } from '@/lib/push/notify';
import { todayInSeoul } from '@me/core/date';
import { createAdminClient } from '@me/core/server/supabase';

export type ScheduleState = { error?: string; value?: string };

const scheduleSchema = z.object({ id: z.uuid('모임을 찾을 수 없어요'), date: z.iso.date('날짜를 골라 주세요') });

/** 일정 바꾸기: 모임 날짜를 바꾼다. 규칙은 `meetingDateError`(현재 모임·지난 모임), 날짜가 실제로 바뀌면 `meeting-datechange` 푸시를 보낸다. */
export async function saveSchedule(_prev: ScheduleState, formData: FormData): Promise<ScheduleState> {
  // 첫 줄: 관리자만. 멤버 로그인 여부와 무관하다.
  if (!(await isAdmin())) redirect('/admin');
  const raw = { id: formData.get('id'), date: formData.get('date') };
  const value = typeof raw.date === 'string' ? raw.date : '';
  const parsed = scheduleSchema.safeParse(raw);
  if (!parsed.success) return { error: z.flattenError(parsed.error).fieldErrors.date?.[0] ?? '모임을 찾을 수 없어요', value };
  const { id, date } = parsed.data;

  const db = createAdminClient();
  const { data: meetings } = await db.from('book_meetings').select('id,number,date,book_id');
  const meeting = (meetings ?? []).find((m) => m.id === id);
  if (!meeting) return { error: '없는 모임이에요', value };
  const { data: book } = meeting.book_id
    ? await db.from('book_books').select('status').eq('id', meeting.book_id).maybeSingle()
    : { data: null };

  const { prev, next } = neighborDates(meetings ?? [], id);
  const reason = meetingDateError({ today: todayInSeoul(new Date()), date, isCurrent: isCurrentMeeting(book?.status), prev, next });
  if (reason) return { error: reason, value };

  if (date !== meeting.date) {
    const { error } = await db.from('book_meetings').update({ date }).eq('id', id);
    if (error) return { error: '저장하지 못했어요. 잠시 뒤에 다시 해 주세요', value };
    // 저장이 끝난 뒤에 보낸다. 알림이 실패해도 저장 결과는 그대로다(notifyMeetingChange가 삼킨다).
    await notifyMeetingChange({ type: 'meeting-datechange', meetingId: id, oldDate: meeting.date });
  }
  revalidatePath('/', 'layout');
  redirect('/admin/meetings?toast=saved');
}
