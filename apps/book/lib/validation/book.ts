import { z } from 'zod';
import { isAllowedCoverUrl } from '../books/cover';
import { GENRES, genreField, list, optional, pagesField } from './admin';

/** 검색에서 고르거나 직접 입력한 책 정보 (추천·선정 화면 공통) */
export const bookFieldsSchema = z.object({
  title: z.string().trim().min(1, '제목을 입력해 주세요').max(200, '제목은 200자까지예요'),
  authors: list,
  translators: list,
  publisher: optional(100),
  publishedDate: z
    .string()
    .trim()
    .transform((s) => (s === '' ? null : s))
    .pipe(z.iso.date('날짜 형식이 맞지 않아요').nullable()),
  isbn13: z
    .string()
    .trim()
    .transform((s) => (s === '' ? null : s))
    .pipe(
      z
        .string()
        .regex(/^\d{13}$/, 'ISBN은 13자리 숫자예요')
        .nullable(),
    ),
  pages: pagesField.pipe(z.number('쪽수를 입력해 주세요')), // 새 책은 쪽수 필수(관리자 수정 폼은 선택)
  genre: genreField.pipe(z.enum(GENRES, '장르를 선택해 주세요')), // 새 책은 장르 필수(관리자 수정 폼은 선택)
  description: optional(3000),
  coverUrl: z
    .string()
    .trim()
    .transform((s) => (s === '' ? null : s))
    .pipe(z.string().refine(isAllowedCoverUrl, '표지 주소를 쓸 수 없어요').nullable()),
  infoSource: z.enum(['kakao', 'manual'], '정보 출처를 알 수 없어요'),
});
export type BookFields = z.infer<typeof bookFieldsSchema>;

/** 추천·선정 이유는 선택. 비우면 null로 저장한다. */
const reason = z
  .string()
  .trim()
  .max(500, '500자까지 쓸 수 있어요')
  .transform((s) => (s === '' ? null : s));

/** 위시리스트 추가하기 */
export const recommendSchema = bookFieldsSchema.extend({ reason: reason });

const selectCommon = {
  selectedBy: z.uuid('선정자를 골라 주세요'),
  reason: reason,
  date: z.iso.date('모임 날짜를 골라 주세요'),
};
/** 이번 달 책 정하기: 위시리스트에서 고르기 */
export const selectExistingSchema = z.object({ bookId: z.uuid('책을 골라 주세요'), ...selectCommon });
/** 이번 달 책 정하기: 새로 검색한 책 */
export const selectNewSchema = bookFieldsSchema.extend(selectCommon);

/** 모임 완료 → 다음 책 선정(관리자). 끝나는 모임 id를 함께 받는다. */
export const finishExistingSchema = selectExistingSchema.extend({ meetingId: z.uuid('모임을 찾을 수 없어요') });
export const finishNewSchema = selectNewSchema.extend({ meetingId: z.uuid('모임을 찾을 수 없어요') });

/** 모임 기록하기 */
export const meetingSchema = z.object({
  id: z.uuid('모임을 찾을 수 없어요'),
  attendees: z.array(z.uuid()),
  intent: z.enum(['save', 'finish']),
});
