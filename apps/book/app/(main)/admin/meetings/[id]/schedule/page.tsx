import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth/admin';
import { fmtDate } from '@/lib/format';
import { canDeleteMeeting } from '@/lib/meeting-rules';
import { getView } from '@/lib/view';
import { deleteMeeting } from '../../../actions';
import { DeleteButton } from '../../../forms';
import { ScheduleForm } from './schedule-form';

export const metadata: Metadata = { title: '일정 바꾸기 · 독서 모임', robots: { index: false } };

/** 일정 바꾸기(관리자): 모임 날짜 수정과 삭제. 현재 모임은 삭제 버튼이 없다. */
export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect('/admin');
  const { id } = await params;
  const { data, bookById } = await getView();
  const meeting = data.meetings.find((m) => m.id === id);
  if (!meeting) notFound();
  const book = meeting.book_id ? bookById.get(meeting.book_id) : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold">{meeting.number}회 일정 바꾸기</h1>
        <p className="mt-1 text-muted">
          {book ? `${book.title} · ` : ''}
          {fmtDate(meeting.date)}
        </p>
      </div>
      <ScheduleForm id={meeting.id} date={meeting.date} />
      {canDeleteMeeting(book?.status) ? (
        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-sm text-muted">지난 모임이라 기록을 지울 수 있어요.</p>
          <DeleteButton action={deleteMeeting} id={meeting.id} what={`제${meeting.number}회 모임 기록을 삭제합니다.`} />
        </div>
      ) : (
        <p className="border-t border-line pt-4 text-sm text-muted">지금 읽는 책의 모임이라 지울 수 없어요.</p>
      )}
      <Link href="/admin/meetings" className="text-sm font-medium text-muted underline underline-offset-2">
        모임 목록으로
      </Link>
    </div>
  );
}
