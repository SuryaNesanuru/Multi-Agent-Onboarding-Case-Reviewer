import { z } from 'zod'

export const agents = ['documents', 'identity', 'risk', 'recommendation'] as const
export type AgentId = typeof agents[number]
export type Actor = AgentId | 'supervisor' | 'reviewer' | 'policy'
export const roles = {
  documents: { name: 'Document completeness', goal: 'Check for valid identity, address and income evidence.' },
  identity: { name: 'Identity consistency', goal: 'Compare the declared name, birth date and address with the documents.' },
  risk: { name: 'Risk indicators', goal: 'Screen the supplied watchlist, exposure and activity indicators.' },
  recommendation: { name: 'Recommendation', goal: 'Combine all three reports and explain the proposed outcome.' },
  supervisor: { name: 'Supervisor', goal: 'Dispatch independent checks, validate reports and coordinate retries.' },
  policy: { name: 'Decision policy', goal: 'Apply the selected autonomy mode.' },
  reviewer: { name: 'Human reviewer', goal: 'Record a final decision.' },
} satisfies Record<Actor, {name: string; goal: string}>

export const modes = {
  approval: 'Human approval required',
  exceptions: 'Review on exception',
} as const
export const requestSchema = z.strictObject({
  caseId: z.string().min(1),
  mode: z.enum(['approval', 'exceptions']),
})
export type ReviewRequest = z.infer<typeof requestSchema>
export const actionSchema = z.strictObject({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(5).max(300),
})
export type ReviewAction = z.infer<typeof actionSchema>

export interface OnboardingCase {
  id: string
  scenario: string
  name: string
  birthDate: string
  nationality: string
  address: string
  occupation: string
  employer: string
  account: string
  documents: {
    passport: { id: string; name: string; birthDate: string; expires: string } | null
    utilityBill: { address: string; issued: string } | null
    payslip: { employer: string; issued: string } | null
  }
  risk: { watchlist: 'clear' | 'possible' | 'confirmed'; pep: boolean; unusualActivity: boolean }
  simulation?: 'retry' | 'incomplete'
}

const check = <T extends string>(label: T) => z.strictObject({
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
export type Reports = { [K in AgentId]: z.infer<(typeof reportSchemas)[K]> }
export type Specialist = Exclude<AgentId, 'recommendation'>
export type Evidence = { [K in Specialist]: Reports[K] | null }
export type Recommendation = Reports['recommendation']
export type RunState = 'running' | 'pending' | 'decided'
export interface Trace {
  at: string
  actor: Actor
  event: 'started' | 'retry' | 'completed' | 'failed' | 'pending' | 'decided'
  message: string
  attempt?: number
}
export interface Run extends ReviewRequest {
  id: string
  profile: OnboardingCase
  startedAt: string
  state: RunState
  reports: Partial<Reports>
  fallback?: Recommendation
  action?: ReviewAction & { by: 'reviewer' | 'policy'; at: string }
  trace: Trace[]
}
export type Summary = Omit<Run, 'profile' | 'reports' | 'trace' | 'fallback'> & {
  name: string
  outcome?: Recommendation['outcome']
}
export const resultOf = (run: Run) => run.reports.recommendation ?? run.fallback
