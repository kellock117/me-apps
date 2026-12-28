/**
 * "이전 운동 기록"의 달력(#138): 한 달 칸에 운동한 날의 종류를 글자로 쌓는다. 운동한 날만 누를 수 있다.
 * history.tsx가 열고 닫으며, 필터를 거친 기록을 받는다. 보고 있는 달도 그쪽 상태다(상세를 다녀와도 남게).
 */
import { PART_LABEL } from '@/lib/exercises';
import { kindsByDate, monthCells, shiftMonth, type Entry, type Kind } from '@/lib/history';

const KIND_LABEL: Record<Kind, string> = { run: '러닝', ...PART_LABEL };

export default function HistoryCalendar({
  entries,
  month,
  onMonth,
  onPick,
}: {
  entries: Entry[];
  /** 'YYYY-MM' */
  month: string;
  onMonth: (month: string) => void;
  onPick: (date: string) => void;
}) {
  const kinds = kindsByDate(entries);
  const [year, mm] = month.split('-');

  return (
    <section className="card cal" aria-label="달력">
      <div className="calhead">
        <button type="button" className="nav" aria-label="이전 달" onClick={() => onMonth(shiftMonth(month, -1))}>
          ‹
        </button>
        <b aria-live="polite">
          {year}년 {Number(mm)}월
        </b>
        <button type="button" className="nav" aria-label="다음 달" onClick={() => onMonth(shiftMonth(month, 1))}>
          ›
        </button>
      </div>
      <div className="calgrid">
        {[...'일월화수목금토'].map((d) => (
          <i key={d} aria-hidden="true">
            {d}
          </i>
        ))}
        {monthCells(month).map((date, i) => {
          if (!date) return <span key={`blank-${i}`} />;
          const day = Number(date.slice(8));
          const found = kinds.get(date);
          if (!found) {
            return (
              <span key={date} className="calday">
                {day}
              </span>
            );
          }
          return (
            <button
              key={date}
              type="button"
              className="calday"
              aria-label={`${Number(mm)}월 ${day}일 ${found.map((k) => KIND_LABEL[k]).join(', ')}`}
              onClick={() => onPick(date)}
            >
              {day}
              {found.map((k) => (
                <small key={k}>{KIND_LABEL[k]}</small>
              ))}
            </button>
          );
        })}
      </div>
    </section>
  );
}
