import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, Section } from '@me/ui/section';
import { isAdmin } from '@/lib/auth/admin';
import { getClubData } from '@/lib/data';
import { deleteRating } from './actions';
import { AdminLoginForm, DeleteButton, LogoutButton, DevGuideToggle, MemberForm, TestPushButton } from './forms';

export const metadata: Metadata = { title: '관리 · 독서 모임', robots: { index: false } };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await isAdmin())) {
    return (
      <div className="space-y-4">
        <h1 className="font-serif text-2xl font-bold">관리</h1>
        <p className="text-sm text-muted">관리자 비밀번호를 한 번 더 입력해야 열려요.</p>
        <AdminLoginForm />
      </div>
    );
  }

  const { error } = await searchParams;
  const { members, books, meetings, ratings } = await getClubData();
  const bookTitle = new Map(books.map((b) => [b.id, b.title]));
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="font-serif text-2xl font-bold">관리</h1>
        <LogoutButton />
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-danger p-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <Section title="백업">
        <Card className="space-y-2 text-sm">
          <p className="text-muted">매주 월요일에 자동으로 저장되고 12주 동안 보관돼요.</p>
          <div className="flex flex-wrap gap-2">
            <a href="/admin/backup" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-semibold text-accent-ink">
              최신 백업 내려받기
            </a>
            <a href="/admin/backup?fresh=1" className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 font-medium">
              지금 상태 내려받기
            </a>
          </div>
        </Card>
      </Section>

      <Section title="푸시 알림">
        <Card className="space-y-2 text-sm">
          <p className="text-muted">내 기기에만 가요. 🔔 아래에서 이 기기의 알림을 켜 둬야 받아요.</p>
          <TestPushButton />
          {process.env.NODE_ENV !== 'production' && <DevGuideToggle />}
        </Card>
      </Section>

      <Section title="멤버">
        <div className="space-y-3">
          {members.map((m) => (
            <Card key={m.id}>
              <p className="mb-3 flex items-center gap-2 font-semibold">
                <span className="size-4 rounded-full" style={{ backgroundColor: m.color }} aria-hidden />
                {m.name}
              </p>
              <MemberForm member={m} />
            </Card>
          ))}
          <Card>
            <p className="mb-3 font-semibold">멤버 추가</p>
            <MemberForm />
          </Card>
        </div>
      </Section>

      <Section title="책과 모임">
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/books" className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 font-medium">
            책 ({books.length})
          </Link>
          <Link href="/admin/meetings" className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 font-medium">
            모임 ({meetings.length})
          </Link>
        </div>
      </Section>

      <Section title={`평점 (${ratings.length})`}>
        <div className="space-y-2">
          {ratings.map((r) => (
            <Card key={r.id} className="flex items-center justify-between gap-3">
              <span className="text-sm">
                {bookTitle.get(r.book_id) ?? '?'} · {memberName.get(r.member_id) ?? '?'} · {r.score}점
              </span>
              <DeleteButton
                action={deleteRating}
                id={r.id}
                what={`${memberName.get(r.member_id) ?? '?'}님이 「${bookTitle.get(r.book_id) ?? '?'}」에 준 ${r.score}점 평점을 삭제합니다.`}
              />
            </Card>
          ))}
        </div>
      </Section>
    </div>
  );
}
