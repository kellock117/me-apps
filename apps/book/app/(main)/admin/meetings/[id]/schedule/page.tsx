import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Card } from '@me/ui/section';
import { isAdmin } from '@/lib/auth/admin';
import { fmtDate } from '@/lib/format';
import { getView } from '@/lib/view';

export const metadata: Metadata = { title: '일정 바꾸기 · 독서 모임', robots: { index: false } };

/** 일정 바꾸기(관리자). 날짜 수정·삭제는 아직 없다(스펙 #79의 다른 티켓에서 채운다). 지금은 이동만 된다. */
export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) redirect('/admin');
  const { id } = await params;
  const { data } = await getView();
  const meeting = data.meetings.find((m) => m.id === id);
  if (!meeting) notFound();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold">{meeting.number}회 일정 바꾸기</h1>
        <p className="mt-1 text-muted">{fmtDate(meeting.date)}</p>
      </div>
      <Card className="text-sm text-muted">일정 바꾸기는 준비 중이에요.</Card>
      <Link href="/admin/meetings" className="text-sm font-medium text-muted underline underline-offset-2">
        모임 목록으로
      </Link>
    </div>
  );
}
