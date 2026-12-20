import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { SelectForm } from '@/components/select-form';
import { isAdmin } from '@/lib/auth/admin';
import { canFinishMeeting, canRecordMeeting, RECORD_NOT_YET_MESSAGE } from '@/lib/meeting-rules';
import { nextSelector } from '@/lib/stats';
import { getView } from '@/lib/view';
import { finishAndSelect } from './actions';

export const metadata: Metadata = { title: '모임 완료 · 독서 모임', robots: { index: false } };

/** 모임 완료 → 다음 책 선정. 이전 책은 저장할 때까지 읽는 중으로 그대로 둔다. "나중에 정할게요"는 없다. */
export default async function FinishMeetingPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect('/admin');
  const { id } = await params;
  const { data, s, bookById, today } = await getView();
  const meeting = data.meetings.find((m) => m.id === id);
  if (!meeting) notFound();
  if (!canRecordMeeting(today, meeting.date)) redirect(`/admin/meetings?error=${encodeURIComponent(RECORD_NOT_YET_MESSAGE)}`);
  const book = meeting.book_id ? bookById.get(meeting.book_id) : undefined;
  if (!book || !canFinishMeeting(book.status))
    redirect('/admin/meetings?error=' + encodeURIComponent('읽는 중인 책의 모임에서만 완료할 수 있어요'));

  const selector = nextSelector(s.members, s.books, s.meetings);
  const active = data.members.filter((m) => m.status === 'active').sort((a, b) => a.rotation_order - b.rotation_order);
  const wishlist = data.books
    .filter((b) => b.status === 'wishlist')
    .map((b) => ({
      id: b.id,
      title: b.title,
      authors: b.authors.join(', '),
      interest: data.interests.filter((i) => i.book_id === b.id).length,
    }))
    .sort((a, b) => b.interest - a.interest || a.title.localeCompare(b.title));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold">다음 책 정하기</h1>
        <p className="mt-1 text-muted">『{book.title}』 모임을 마쳤어요. 다음 책과 날짜를 정해 주세요.</p>
      </div>
      <SelectForm
        action={finishAndSelect}
        meetingId={meeting.id}
        submitLabel="모임 완료하고 다음 책 정하기"
        members={active.map((m) => ({ id: m.id, name: m.name }))}
        defaultSelectedBy={selector?.id ?? active[0]?.id ?? ''}
        wishlist={wishlist}
      />
    </div>
  );
}
