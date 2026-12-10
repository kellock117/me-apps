import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth/admin';
import { fmtDate } from '@/lib/format';
import { canFinishMeeting, canRecordMeeting, RECORD_NOT_YET_MESSAGE } from '@/lib/meeting-rules';
import { getView } from '@/lib/view';
import { MeetingForm } from './meeting-form';

export const metadata: Metadata = { title: '모임 기록하기 · 독서 모임', robots: { index: false } };

export default async function EditMeetingPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect('/admin');
  const { id } = await params;
  const { data, bookById, today } = await getView();
  const meeting = data.meetings.find((m) => m.id === id);
  if (!meeting) notFound();
  // 주소를 직접 열어도 모임 날짜 전에는 기록 화면을 열지 않는다
  if (!canRecordMeeting(today, meeting.date)) redirect(`/admin/meetings?error=${encodeURIComponent(RECORD_NOT_YET_MESSAGE)}`);

  const book = meeting.book_id ? bookById.get(meeting.book_id) : undefined;
  const members = data.members.filter((m) => m.status === 'active').sort((a, b) => a.rotation_order - b.rotation_order);
  const recorded = data.attendees.filter((a) => a.meeting_id === id).map((a) => a.member_id);
  // 아직 참석자 기록이 없으면 활동 중인 멤버 전원을 체크해 둔다
  const attendeeIds = recorded.length ? recorded : members.map((m) => m.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold">{meeting.number}회 모임 기록하기</h1>
        <p className="mt-1 text-muted">
          {book ? `${book.title} · ` : ''}
          {fmtDate(meeting.date)}
        </p>
      </div>
      <MeetingForm
        meeting={{ id: meeting.id, date: meeting.date, questions: meeting.questions ?? '' }}
        members={members.map((m) => ({ id: m.id, name: m.name }))}
        attendeeIds={attendeeIds}
        canFinish={canFinishMeeting(book?.status)}
      />
    </div>
  );
}
