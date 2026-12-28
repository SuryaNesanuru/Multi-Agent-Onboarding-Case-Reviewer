import { setTimeout as wait } from 'node:timers/promises'
import { reportSchemas } from '../shared/schemas.js'
import { roles } from '../shared/contracts.js'
import type { AgentId, Evidence, OnboardingCase, Recommendation, Reports } from '../shared/contracts.js'
import { asOf } from './samples.js'

interface Inputs {
  documents: Pick<OnboardingCase, 'documents' | 'employer'>
  identity: Pick<OnboardingCase, 'name' | 'birthDate' | 'address'> &
    Pick<OnboardingCase['documents'], 'passport' | 'utilityBill'>
  risk: OnboardingCase['risk']
  recommendation: Evidence
}

interface Agent<K extends AgentId> {
  id: K
  goal: string
  execute(input: Inputs[K]): Reports[K]
}
function agent<K extends AgentId>(id: K, execute: Agent<K>['execute']): Agent<K> {
  return { id, goal: roles[id].goal, execute }
}

const fresh = (date: string) => {
  const days = (Date.parse(asOf) - Date.parse(date)) / 86_400_000
  return days >= 0 && days <= 90
}
const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase()

const documents = agent('documents', ({ documents: { passport, utilityBill, payslip }, employer }) => {
  const validPassport = passport && passport.expires >= asOf
  const validBill = utilityBill && fresh(utilityBill.issued)
  const validPay =
    payslip && fresh(payslip.issued) && normalized(employer) === normalized(payslip.employer)
  return [
    {
      label: 'Passport',
      status: validPassport ? 'pass' : 'flag',
      detail: !passport
        ? 'Passport is missing.'
        : validPassport
          ? 'Passport is in date.'
          : 'Passport has expired.',
    },
    {
      label: 'Utility bill',
      status: validBill ? 'pass' : 'flag',
      detail: !utilityBill
        ? 'Utility bill is missing.'
        : validBill
          ? 'Address evidence is current.'
          : 'Bill is outside the 90-day window.',
    },
    {
      label: 'Payslip',
      status: validPay ? 'pass' : 'flag',
      detail: !payslip
        ? 'Payslip is missing.'
        : validPay
          ? 'Recent payslip matches the employer.'
          : 'Check payslip date and employer.',
    },
  ]
})

function compare(declared: string, supplied?: string) {
  if (!supplied) return { status: 'unknown', detail: 'No evidence available to compare.' } as const
  return normalized(declared) === normalized(supplied)
    ? ({ status: 'pass', detail: 'Matches the supporting document.' } as const)
    : ({
        status: 'flag',
        detail: `Declared “${declared}” differs from document “${supplied}”.`,
      } as const)
}
const identity = agent('identity', ({ name, birthDate, address, passport, utilityBill }) => [
  { label: 'Full name', ...compare(name, passport?.name) },
  { label: 'Date of birth', ...compare(birthDate, passport?.birthDate) },
  { label: 'Address', ...compare(address, utilityBill?.address) },
])

const risk = agent('risk', ({ watchlist, pep, unusualActivity }) => [
  {
    label: 'Watchlist',
    status: watchlist === 'confirmed' ? 'block' : watchlist === 'possible' ? 'flag' : 'pass',
    detail:
      watchlist === 'clear'
        ? 'No match reported.'
        : watchlist === 'confirmed'
          ? 'Confirmed synthetic match.'
          : 'Possible match needs investigation.',
  },
  {
    label: 'Political exposure',
    status: pep ? 'flag' : 'pass',
    detail: pep ? 'Political exposure reported.' : 'No exposure reported.',
  },
  {
    label: 'Activity',
    status: unusualActivity ? 'flag' : 'pass',
    detail: unusualActivity ? 'Unusual activity reported.' : 'No unusual activity reported.',
  },
])

const recommendation = agent('recommendation', (evidence) => {
  const reasons: string[] = []
  let incomplete = false
  let blocked = false
  for (const key of ['documents', 'identity', 'risk'] as const) {
    const report = evidence[key]
    if (!report) {
      incomplete = true
      reasons.push(roles[key].name + ' report unavailable after retries.')
      continue
    }
    for (const item of report) {
      if (item.status === 'block') blocked = true
      if (item.status === 'unknown') incomplete = true
      if (item.status !== 'pass') reasons.push(item.label + ' — ' + item.detail)
    }
  }
  if (incomplete) return referral('Evidence is incomplete. A reviewer must resolve the gaps.', reasons)
  if (blocked)
    return {
      outcome: 'reject',
      rationale: 'A confirmed watchlist match triggered the rejection rule.',
      reasons,
    }
  if (reasons.length) return referral('Flagged evidence requires a manual review.', reasons)
  return {
    outcome: 'approve',
    rationale: 'All nine checks passed across the three specialist reports.',
    reasons: [
      'All required documents are current.',
      'Identity and address details match.',
      'No risk indicators were flagged.',
    ],
  }
})
export function referral(rationale: string, reasons: string[]): Recommendation {
  return { outcome: 'refer', rationale, reasons }
}

export const team = { documents, identity, risk, recommendation }
export interface Assignment<K extends AgentId> {
  agent: Agent<K>
  input: Inputs[K]
  attempt: number
  simulation: OnboardingCase['simulation']
  signal: AbortSignal
}
// Provider data is untrusted until the supervisor validates it against the agent's schema.
export type Provider = <K extends AgentId>(assignment: Assignment<K>) => Promise<unknown>
export function mockProvider(delayMs = 0): Provider {
  return async ({ agent, input, attempt, simulation, signal }) => {
    if (delayMs) await wait(delayMs + agentsOffset[agent.id], undefined, { signal })
    if (agent.id === 'identity' && simulation === 'retry' && attempt === 1)
      throw new Error('Unavailable')
    if (agent.id === 'risk' && simulation === 'incomplete') return []
    return agent.execute(input)
  }
}
const agentsOffset = { documents: 0, identity: 260, risk: 520, recommendation: 0 }

export function validate<K extends AgentId>(id: K, output: unknown): Reports[K] {
  return reportSchemas[id].parse(output) as Reports[K]
}
