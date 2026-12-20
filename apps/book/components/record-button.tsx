'use client';

import Link from 'next/link';
import { useRef } from 'react';

const button = 'inline-flex min-h-11 items-center rounded-xl border border-line px-3 text-sm font-medium';

/**
 * 관리자 모임 페이지의 `기록하기`. 모임 날짜가 되기 전이면 이동하지 않고 "아직 기록할 수 없어요" 창을 띄운다(확인창이 아니라 차단).
 * 날짜 판단은 서버가 하고(`canRecordMeeting`), 여기서는 결과(`allowed`)만 받는다.
 */
export function RecordButton({ href, allowed }: { href: string; allowed: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  if (allowed) {
    return (
      <Link href={href} className={button}>
        기록하기
      </Link>
    );
  }
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={button}>
        기록하기
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="record-block-title"
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-line bg-surface p-0 text-ink backdrop:bg-black/50"
      >
        <div className="space-y-4 p-5">
          <h2 id="record-block-title" className="font-serif text-lg font-bold">
            아직 기록할 수 없어요
          </h2>
          <p className="text-sm text-muted">모임 날짜가 되면 기록할 수 있어요.</p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-accent px-4 font-semibold text-accent-ink"
          >
            확인
          </button>
        </div>
      </dialog>
    </>
  );
}
