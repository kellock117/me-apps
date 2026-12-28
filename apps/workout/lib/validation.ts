/**
 * 서버 액션이 받는 값의 검증 규칙(zod). 화면에서 온 값은 믿지 않고 여기서 한 번 걸러서 DB에 넣는다.
 */
import { z } from 'zod';

const ms = z.number().int().positive();

export const finishSchema = z
  .object({
    /** 화면이 만든 세션 id. 같은 id로 다시 저장하면 덮어쓴다(저장 도중 끊겨도 다시 눌러도 안전) */
    id: z.string().min(1).max(64),
    part: z.enum(['lower', 'upper']),
    startedAt: ms,
    endedAt: ms,
    /** 계획한 세트를 모두 끝냈는가 */
    finished: z.boolean(),
    memo: z.string().max(2000),
    sets: z
      .array(
        z.object({
          exercise: z.string().min(1).max(100),
          ord: z.number().int().min(1).max(50),
          setNo: z.number().int().min(1).max(100),
          reps: z.number().int().min(0).max(1000),
          unit: z.enum(['회', '초']),
          startedAt: ms,
          endedAt: ms,
          extra: z.boolean(),
          edited: z.boolean(),
        }),
      )
      .min(1)
      .max(200),
  })
  .refine((v) => v.endedAt >= v.startedAt, { message: '종료가 시작보다 빠를 수 없어요' });

export type FinishInput = z.infer<typeof finishSchema>;

const sec = z.number().int().min(-86_400).max(604_800);
const finite = z.number();

/** 가져온 달리기 한 건. 상세 모양은 lib/runs.ts의 RunDetails와 같다(모르는 값은 버린다). */
export const runImportSchema = z.object({
  startedAt: ms,
  durationSec: z.number().int().min(0).max(604_800),
  distanceKm: z.number().min(0).max(10_000).nullable(),
  details: z.object({
    elapsedSec: sec,
    samples: z
      .array(z.tuple([sec, sec, finite]))
      .max(100_000)
      .optional(),
    events: z
      .array(z.tuple([z.string().max(40), sec, sec.nullable()]))
      .max(10_000)
      .optional(),
    route: z
      .array(z.tuple([sec.nullable(), finite.min(-90).max(90), finite.min(-180).max(180), finite.nullable(), finite.nullable()]))
      .max(100_000)
      .optional(),
    elevationM: finite.optional(),
    temperatureC: finite.optional(),
    humidityPct: finite.optional(),
    activeKcal: finite.optional(),
    basalKcal: finite.optional(),
    indoor: z.boolean().optional(),
  }),
});

export type RunImportInput = z.infer<typeof runImportSchema>;

/** 경로를 읽을 달리기의 id */
export const runIdSchema = z.uuid();

/** 수기로 넣는 달리기. 날짜와 페이스는 서버에서 계산한다. */
export const runManualSchema = z.object({
  startedAt: ms,
  durationSec: z.number().int().min(1).max(604_800),
  distanceKm: z.number().min(0.01).max(1_000),
});

export type RunManualInput = z.infer<typeof runManualSchema>;

/** 임시 저장(draft)은 화면 상태를 통째로 받는다. 내용 모양은 화면이 책임지고, 여기서는 크기만 제한한다. */
export const MAX_DRAFT_BYTES = 200_000;
