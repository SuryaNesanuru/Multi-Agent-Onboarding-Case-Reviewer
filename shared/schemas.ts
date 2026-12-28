import { z } from 'zod'

export const requestSchema = z.strictObject({
  caseId: z.string().min(1),
  mode: z.enum(['approval', 'exceptions']),
})

export const actionSchema = z.strictObject({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(5).max(300),
})

const check = <T extends string>(label: T) =>
  z.strictObject({
    label: z.literal(label),
    status: z.enum(['pass', 'flag', 'block', 'unknown']),
    detail: z.string().trim().min(1),
  })
export const reportSchemas = {
  documents: z.tuple([check('Passport'), check('Utility bill'), check('Payslip')]),
  identity: z.tuple([check('Full name'), check('Date of birth'), check('Address')]),
  risk: z.tuple([check('Watchlist'), check('Political exposure'), check('Activity')]),
  recommendation: z.strictObject({
    outcome: z.enum(['approve', 'reject', 'refer']),
    rationale: z.string().trim().min(1),
    reasons: z.array(z.string().min(1)).min(1),
  }),
}
