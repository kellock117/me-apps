import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Card, Section } from '@me/ui/section';
import { isAdmin } from '@/lib/auth/admin';
import { getClubData } from '@/lib/data';
import { GENRES } from '@/lib/validation/admin';
import { deleteBook } from '../actions';
import { BookForm, DeleteButton } from '../forms';

export const metadata: Metadata = { title: '관리 · 책 · 독서 모임', robots: { index: false } };

/** 관리자 책 페이지. 예전 /admin의 "책" 구역을 그대로 옮겼다. */
export default async function AdminBooksPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await isAdmin())) redirect('/admin');
  const { error } = await searchParams;
  const { books } = await getClubData();

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="font-serif text-2xl font-bold">관리 · 책</h1>
        <Link href="/admin" className="text-sm font-medium text-muted underline underline-offset-2">
          관리 홈
        </Link>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-danger p-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <Section title={`책 (${books.length})`}>
        <div className="space-y-3">
          {books.map((b) => (
            <Card key={b.id}>
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-medium">
                  <span>{b.title}</span>
                  <span className="text-xs text-muted">{b.status}</span>
                </summary>
                <div className="mt-3 space-y-4">
                  <BookForm book={b} genres={GENRES} />
                  <DeleteButton
                    action={deleteBook}
                    id={b.id}
                    what={`책 「${b.title}」을(를) 삭제합니다. 이 책의 평점과 관심 표시도 함께 지워져요.`}
                  />
                </div>
              </details>
            </Card>
          ))}
        </div>
      </Section>
    </div>
  );
}
