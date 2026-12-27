'use client';

/**
 * 달리기 수기 입력(#137): 입력 → 확인 → 저장. 저장 뒤에는 고치거나 지울 수 없어 확인 화면에서
 * 실제로 저장될 날짜(새벽 5시 전 시작은 전날)를 보여 준다. 시각은 기기 시간대와 상관없이 서울이다.
 */
import { unstable_isUnrecognizedActionError } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { addManualRun } from '@/app/(main)/actions';
import { dur, hm, workoutDate } from '@/lib/calc';
import { distanceText, paceText, seoulTime } from '@/lib/runs';

interface Run {
  startedAt: number;
  durationSec: number;
  distanceKm: number;
}

const EMPTY = { date: '', time: '', km: '', h: '', m: '', s: '' };

export default function RunManual({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [run, setRun] = useState<Run | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const review = (e: FormEvent) => {
    e.preventDefault();
    const startedAt = seoulTime(form.date, form.time);
    const durationSec = Number(form.h) * 3600 + Number(form.m) * 60 + Number(form.s);
    // 확인 화면에 보이는 값(소수 둘째 자리)과 저장 값이 같아야 한다
    const distanceKm = Math.round(Number(form.km) * 100) / 100;
    if (startedAt === null) return setError('날짜와 시작 시각을 넣어 주세요');
    if (!(distanceKm >= 0.01)) return setError('거리를 넣어 주세요');
    if (!(durationSec > 0)) return setError('달린 시간을 넣어 주세요');
    setError('');
    setRun({ startedAt, durationSec, distanceKm });
  };

  const save = async () => {
    if (!run) return;
    setSaving(true);
    setError('');
    try {
      const res = await addManualRun(run);
      if (!res.ok) setError(res.error);
      else if (res.result === 'exists') setError('이미 있어요. 같은 날에 거리가 0.1km 이내인 기록이 있어 저장하지 않았어요.');
      else setSaved(true);
    } catch (e) {
      setError(
        unstable_isUnrecognizedActionError(e)
          ? '앱이 새 버전으로 바뀌었어요. 앱을 완전히 껐다 다시 열고 입력해 주세요.'
          : '네트워크가 불안정해요. 잠시 뒤 다시 눌러 주세요.',
      );
    }
    setSaving(false);
  };

  if (saved)
    return (
      <div className="log">
        <div className="msg ok" role="status">
          저장했어요.
        </div>
        <button type="button" className="btn big pri" onClick={onClose}>
          확인
        </button>
      </div>
    );

  const alert = error && (
    <div className="msg err" role="alert">
      {error}
    </div>
  );

  if (run)
    return (
      <div className="log">
        <p className="lead">저장한 뒤에는 고치거나 지울 수 없어요. 값을 확인해 주세요.</p>
        <table className="tbl">
          <tbody>
            {[
              ['날짜', workoutDate(run.startedAt).replaceAll('-', '.')],
              ['시작 시각', hm(run.startedAt)],
              ['거리', distanceText(run.distanceKm)],
              ['달린 시간', dur(run.durationSec * 1000)],
              ['페이스', paceText(Math.round(run.durationSec / run.distanceKm))],
            ].map(([k, v]) => (
              <tr key={k}>
                <td>{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {workoutDate(run.startedAt) !== form.date && <p className="small">새벽 5시 전에 시작한 달리기는 전날로 저장해요.</p>}
        {alert}
        <div className="row2">
          <button
            type="button"
            className="btn"
            disabled={saving}
            onClick={() => {
              setError('');
              setRun(null);
            }}
          >
            고치기
          </button>
          <button type="button" className="btn pri" disabled={saving} onClick={save}>
            저장
          </button>
        </div>
      </div>
    );

  return (
    <form className="log" onSubmit={review} noValidate>
      <label className="field">
        날짜
        <input type="date" value={form.date} onChange={set('date')} />
      </label>
      <label className="field">
        시작 시각
        <input type="time" value={form.time} onChange={set('time')} />
      </label>
      <label className="field">
        거리 (km)
        <input type="number" inputMode="decimal" min={0} step="0.01" value={form.km} onChange={set('km')} />
      </label>
      <fieldset className="field hms">
        <legend>달린 시간</legend>
        {(
          [
            ['h', '시간'],
            ['m', '분'],
            ['s', '초'],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            <input type="number" inputMode="numeric" min={0} step={1} value={form[k]} onChange={set(k)} />
            {label}
          </label>
        ))}
      </fieldset>
      {alert}
      <div className="row2">
        <button type="button" className="btn" onClick={onBack}>
          돌아가기
        </button>
        <button type="submit" className="btn pri">
          다음
        </button>
      </div>
    </form>
  );
}
