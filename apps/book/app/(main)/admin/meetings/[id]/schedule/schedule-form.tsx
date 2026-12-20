'use client';

import { useActionState } from 'react';
import { saveSchedule, type ScheduleState } from './actions';

const input = 'min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base';

/** 일정 바꾸기 폼: 날짜 하나. 규칙에 어긋나면 이유를 보여 주고 저장하지 않는다. */
export function ScheduleForm({ id, date }: { id: string; date: string }) {
  const [state, action, pending] = useActionState<ScheduleState, FormData>(saveSchedule, {});
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="id" value={id} />
      <div>
        <label htmlFor="date" className="mb-2 block text-sm font-medium">
          모임 날짜
        </label>
        <input
          id="date"
          name="date"
          type="date"
          defaultValue={state.value ?? date}
          className={input}
          aria-invalid={state.error ? true : undefined}
        />
        {state.error && (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {state.error}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="min-h-12 w-full rounded-xl bg-accent px-4 text-base font-semibold text-accent-ink disabled:opacity-60"
      >
        {pending ? '저장 중…' : '날짜 저장'}
      </button>
    </form>
  );
}
