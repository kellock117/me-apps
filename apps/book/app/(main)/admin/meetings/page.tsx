import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Avatar } from '@/components/avatar';
import { Cover } from '@/components/cover';
import { RecordButton } from '@/components/record-button';
import { Card } from '@me/ui/section';
import { isAdmin } from '@/lib/auth/admin';
import { fmtDate, fmtDday, fmtScore } from '@/lib/format';
import { canRecordMeeting } from '@/lib/meeting-rules';
import { bookAverage, daysBetween } from '@/lib/stats';
import { getView } from '@/lib/view';

export const metadata: Metadata = { title: '관리 · 모임 · 독서 모임', robots: { index: false } };

const button = 'inline-flex min-h-11 items-center rounded-xl border border-line px-3 text-sm font-medium';

/** 관리자 모임 페이지. 공개 /meetings와 같은 모양에 모임마다 `일정 바꾸기`·`기록하기`·삭제 버튼을 둔다. */
export default async function AdminMeetingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await isAdmin())) redirect('/admin');
  const { error } = await searchParams;
  const { data, s, today, memberById, bookById } = await getView();
  const list = [...data.meetings].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-serif text-2xl font-bold">관리 · 모임</h1>
        <Link href="/admin" className="text-sm font-medium text-muted underline underline-offset-2">
          관리 홈
        </Link>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-danger p-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      {list.length === 0 ? (
        <Card className="text-center text-muted">아직 모임 기록이 없어요</Card>
      ) : (
        <ol className="relative space-y-4 border-l-2 border-line pl-5">
          {list.map((m) => {
            const book = m.book_id ? bookById.get(m.book_id) : undefined;
            const upcoming = m.date >= today;
            const who = data.attendees
              .filter((a) => a.meeting_id === m.id)
              .map((a) => memberById.get(a.member_id))
              .filter((x): x is NonNullable<typeof x> => !!x);
            const avg = m.book_id ? bookAverage(s.ratings, m.book_id).avg : null;
            return (
              <li key={m.id} id={`m-${m.id}`} className="relative scroll-mt-20">
                <span
                  aria-hidden
                  className={`absolute -left-[1.72rem] top-5 size-3 rounded-full border-2 border-paper ${upcoming ? 'bg-accent' : 'bg-line'}`}
                />
                <div className={`flex gap-3 rounded-2xl border bg-surface p-3 ${upcoming ? 'border-accent border-2' : 'border-line'}`}>
                  <div className="w-16 shrink-0">
                    {book ? (
                      <Cover title={book.title} authors={book.authors} genre={book.genre} coverPath={book.cover_path} />
                    ) : (
                      <div className="flex aspect-[2/3] items-center justify-center rounded-md border border-dashed border-line text-[11px] text-muted">
                        책 미정
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-serif text-lg font-bold">{m.number}회</span>
                      {upcoming && (
                        <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-accent-ink">
                          다가오는 모임 · {fmtDday(daysBetween(today, m.date))}
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-muted">{fmtDate(m.date)}</p>
                    {book && <p className="truncate font-medium">{book.title}</p>}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <ul
                        className="flex -space-x-1"
                        aria-label={who.length ? `참석자 ${who.map((w) => w.name).join(', ')}` : '참석자 기록 없음'}
                      >
                        {who.map((w) => (
                          <li key={w.id}>
                            <Avatar id={w.id} name={w.name} color={w.color} />
                          </li>
                        ))}
                      </ul>
                      {!upcoming && (
                        <span className="text-sm tabular-nums">
                          <span aria-hidden className="text-star">
                            ★
                          </span>{' '}
                          {fmtScore(avg)}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Link href={`/admin/meetings/${m.id}/schedule`} className={button}>
                        일정 바꾸기
                      </Link>
                      <RecordButton href={`/admin/meetings/${m.id}/edit`} allowed={canRecordMeeting(today, m.date)} />
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
