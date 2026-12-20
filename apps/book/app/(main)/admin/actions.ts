'use server';

import { cookies, headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { ADMIN_COOKIE, ADMIN_MAX_AGE_SEC, createAdminToken, isAdmin } from '@/lib/auth/admin';
import { COOKIE_BASE } from '@me/core/auth/cookie';
import { canDeleteMeeting } from '@/lib/meeting-rules';
import { todayInSeoul } from '@me/core/date';
import { checkRateLimit } from '@me/core/auth/rate-limit';
import { safeEqual } from '@me/core/auth/session';
import { createAdminClient } from '@me/core/server/supabase';
import { getCurrentMember } from '@/lib/auth/member';
import { loadPlanData } from '@/lib/push/data';
import { deliverPushes } from '@/lib/push/deliver';
import { planPushes, TEST_CASES, type PlannedPush } from '@/lib/push/plan';
import { bookEditSchema, idSchema, memberSchema } from '@/lib/validation/admin';

export type FormState = { errors?: Record<string, string[]>; ok?: boolean; values?: Record<string, string> };

const str = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v : '');
const fields = (fd: FormData, names: string[]) => Object.fromEntries(names.map((n) => [n, str(fd.get(n))]));
const done = () => revalidatePath('/', 'layout');

/** 모든 관리 액션의 첫 줄. 페이지가 잠겨 있어도 액션은 따로 호출될 수 있어서 다시 확인한다. */
async function requireAdmin() {
  if (!(await isAdmin())) redirect('/admin');
}

export async function adminLogin(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = str(formData.get('password'));
  if (!password) return { errors: { password: ['비밀번호를 입력해 주세요'] } };

  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown';
  const limit = checkRateLimit(`admin:${ip}`, { limit: 10, windowMs: 10 * 60 * 1000 });
  if (!limit.ok) return { errors: { password: [`시도가 너무 많아요. ${Math.ceil(limit.retryAfterMs / 60000)}분 뒤에 다시 해 주세요`] } };

  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) return { errors: { password: ['ADMIN_PASSWORD가 설정되지 않았어요'] } };
  if (!safeEqual(password, secret)) return { errors: { password: ['비밀번호가 맞지 않아요'] } };

  (await cookies()).set(ADMIN_COOKIE, createAdminToken(secret), { ...COOKIE_BASE, maxAge: ADMIN_MAX_AGE_SEC });
  redirect('/admin');
}

export async function adminLogout(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect('/admin');
}

function dbError(message: string): FormState {
  if (message.includes('members_name_key') || message.includes('duplicate key')) return { errors: { form: ['이미 있는 이름이에요'] } };
  return { errors: { form: ['저장하지 못했어요. 잠시 뒤에 다시 해 주세요'] } };
}

/** 멤버 추가(id 없음) 또는 수정(id 있음) */
export async function saveMember(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const values = fields(formData, ['name', 'rotationOrder', 'color', 'status']);
  const parsed = memberSchema.safeParse(values);
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };
  const { name, rotationOrder, color, status } = parsed.data;

  const id = str(formData.get('id'));
  const db = createAdminClient();
  const row = { name, rotation_order: rotationOrder, color, status };
  const { error } = id ? await db.from('book_members').update(row).eq('id', idSchema.parse(id)) : await db.from('book_members').insert(row);
  if (error) return { ...dbError(error.message), values };
  done();
  return { ok: true, values: id ? values : { name: '', rotationOrder: '', color: '#8b5e3c', status: 'active' } };
}

export async function saveBook(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const values = fields(formData, ['id', 'title', 'authors', 'translators', 'publisher', 'pages', 'genre', 'description']);
  const parsed = bookEditSchema.safeParse(values);
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };
  const { id, ...rest } = parsed.data;

  const { error } = await createAdminClient().from('book_books').update(rest).eq('id', id);
  if (error) return { ...dbError(error.message), values };
  done();
  return { ok: true, values };
}

type Target = 'book_books' | 'book_meetings' | 'book_ratings';
const BLOCKED: Record<string, string> = {
  book_books: '이 책에 연결된 모임이 있어서 지울 수 없어요. 모임을 먼저 지워 주세요',
};

async function remove(table: Target, formData: FormData, back: string): Promise<void> {
  await requireAdmin();
  const parsed = idSchema.safeParse(formData.get('id'));
  if (!parsed.success) redirect(`${back}?error=대상을 찾을 수 없어요`);
  const { error } = await createAdminClient().from(table).delete().eq('id', parsed.data);
  if (error) {
    const fk = error.code === '23503';
    redirect(`${back}?error=${encodeURIComponent(fk ? (BLOCKED[table] ?? '다른 데이터가 연결되어 있어요') : '지우지 못했어요')}`);
  }
  done();
  redirect(`${back}?toast=deleted`);
}

export async function deleteBook(formData: FormData) {
  return remove('book_books', formData, '/admin/books');
}
export async function deleteMeeting(formData: FormData) {
  // 현재(읽는 책의) 모임은 지울 수 없다. 화면에서 버튼을 숨기는 것과 별개로 서버도 거절한다.
  await requireAdmin();
  const id = idSchema.safeParse(formData.get('id'));
  if (id.success) {
    const db = createAdminClient();
    const { data: meeting } = await db.from('book_meetings').select('book_id').eq('id', id.data).maybeSingle();
    const { data: book } = meeting?.book_id
      ? await db.from('book_books').select('status').eq('id', meeting.book_id).maybeSingle()
      : { data: null };
    if (!canDeleteMeeting(book?.status)) redirect(`/admin/meetings?error=${encodeURIComponent('지금 읽는 책의 모임은 지울 수 없어요')}`);
  }
  return remove('book_meetings', formData, '/admin/meetings');
}
export async function deleteRating(formData: FormData) {
  return remove('book_ratings', formData, '/admin');
}

/**
 * 테스트 푸시: 지금 로그인한 관리자 본인의 기기에만 보낸다. 제목 앞에 [테스트]를 붙인다.
 * 케이스(`ping` 연결 확인, 주차 알림 여러 모양)는 실제 DB 데이터로 만들고 할 일 모양만 강제한다(planPushes).
 * 보낸 기록은 남기지 않는다(진짜 알림이 테스트 때문에 빠지면 안 된다).
 */
export async function sendTestPush(_prev: FormState & { message?: string }, formData: FormData): Promise<FormState & { message?: string }> {
  const me = await getCurrentMember();
  if (!me) return { errors: { form: ['로그인해 주세요'] } };
  await requireAdmin();
  const picked = z.enum(['ping', ...TEST_CASES]).safeParse(str(formData.get('case')));
  if (!picked.success) return { errors: { form: ['보낼 케이스를 골라 주세요'] } };

  let pushes: PlannedPush[];
  if (picked.data === 'ping') {
    pushes = [{ memberId: me.id, key: null, title: '[테스트] 📚 독서 모임', body: '테스트 알림이에요. 누르면 홈으로 가요.', url: '/' }];
  } else {
    try {
      pushes = planPushes({
        kind: { type: 'test', case: picked.data, memberId: me.id },
        today: todayInSeoul(new Date()),
        ...(await loadPlanData()),
      });
    } catch (e) {
      console.error('테스트 푸시 데이터 읽기 실패', e);
      return { errors: { form: ['데이터를 읽지 못했어요. 서버 로그를 확인해 주세요'] } };
    }
    if (pushes.length === 0)
      return { errors: { form: ['이 케이스를 만들 데이터가 없어요. 다음 모임, 읽는 책, 읽은 책이 필요해요(로컬은 seed:dev)'] } };
  }

  const results = await deliverPushes(pushes);
  const sent = results.reduce((n, r) => n + r.sent, 0);
  const failed = results.reduce((n, r) => n + r.failed, 0);
  if (sent === 0) {
    return {
      errors: {
        form: [
          failed > 0 ? '보내지 못했어요. 서버 로그를 확인해 주세요' : '알림을 켠 기기가 없어요. 🔔에서 이 기기의 알림을 먼저 켜 주세요',
        ],
      },
    };
  }
  return { ok: true, message: `${sent}개 기기로 보냈어요` };
}
