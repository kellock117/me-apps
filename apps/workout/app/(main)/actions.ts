'use server';

/**
 * 운동 앱의 서버 액션. 모든 액션은 첫 줄에서 requireSite()로 잠금을 다시 확인한다
 * (서버 액션은 주소로 직접 호출될 수 있어서 proxy.ts만 믿지 않는다).
 */
import { requireSite } from '@me/core/server/require-site';
import { refresh } from 'next/cache';
import { deleteDraft, getRoute, insertImportedRun, insertManualRun, putDraft, saveSession } from '@/lib/data';
import { APP_ID, PASSWORD_ENV } from '@/lib/site';
import type { LatLng } from '@/lib/runs';
import { finishSchema, MAX_DRAFT_BYTES, runIdSchema, runImportSchema, runManualSchema } from '@/lib/validation';

export type ActionResult = { ok: true } | { ok: false; error: string };

/** 진행 중인 운동을 서버에도 임시 저장한다 (화면이 디바운스해서 부른다). null이면 임시 저장을 지운다. */
export async function saveDraft(state: unknown): Promise<ActionResult> {
  await requireSite(APP_ID, PASSWORD_ENV);
  try {
    if (state === null) await deleteDraft();
    else {
      if (JSON.stringify(state).length > MAX_DRAFT_BYTES) return { ok: false, error: '임시 저장이 너무 커요' };
      await putDraft(state);
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '임시 저장에 실패했어요' };
  }
}

/** 운동을 끝내고 저장한다. 성공하면 임시 저장도 지운다. */
export async function finishWorkout(input: unknown): Promise<ActionResult> {
  await requireSite(APP_ID, PASSWORD_ENV);
  const parsed = finishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? '저장할 값을 확인해 주세요' };
  try {
    await saveSession(parsed.data);
    await deleteDraft();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '저장에 실패했어요' };
  }
}

export type ImportResult = { ok: true; result: 'added' | 'skipped' | 'replaced' } | { ok: false; error: string };

/** 가져온 달리기 한 건을 저장한다(요청 하나에 한 건). */
export async function importRun(input: unknown): Promise<ImportResult> {
  await requireSite(APP_ID, PASSWORD_ENV);
  const parsed = runImportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: '저장할 수 없는 값이 있어요' };
  try {
    return { ok: true, result: await insertImportedRun(parsed.data) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '저장에 실패했어요' };
  }
}

/** 가져오기가 끝나거나 근력 운동을 저장한 뒤 한 번만 부른다. 화면의 이전 운동 기록을 새로 읽게 한다. */
export async function refreshRuns(): Promise<void> {
  await requireSite(APP_ID, PASSWORD_ENV);
  refresh();
}

export type ManualResult = { ok: true; result: 'added' | 'exists' } | { ok: false; error: string };

/** 수기로 넣은 달리기를 저장한다. 같은 달리기가 이미 있으면 저장하지 않고 'exists'. */
export async function addManualRun(input: unknown): Promise<ManualResult> {
  await requireSite(APP_ID, PASSWORD_ENV);
  const parsed = runManualSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: '거리와 시간을 확인해 주세요' };
  try {
    const result = await insertManualRun(parsed.data);
    if (result === 'added') refresh();
    return { ok: true, result };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '저장에 실패했어요' };
  }
}

export type RouteResult = { ok: true; points: LatLng[] } | { ok: false };

/**
 * 러닝 상세의 지도가 부르는 읽기(#139). 서버 컴포넌트가 아니라 액션인 이유: 상세는 라우트가 아니고(D81),
 * 모든 경로를 첫 화면에 실어 보내지 않으려고 상세를 열 때 한 건만 읽는다(D85).
 */
export async function getRunRoute(id: unknown): Promise<RouteResult> {
  await requireSite(APP_ID, PASSWORD_ENV);
  const parsed = runIdSchema.safeParse(id);
  if (!parsed.success) return { ok: false };
  try {
    return { ok: true, points: await getRoute(parsed.data) };
  } catch (e) {
    console.error(e);
    return { ok: false };
  }
}
