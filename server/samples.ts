import type { OnboardingCase } from '../shared/contracts.js'

// Fictional fixtures evaluated at a fixed instant so outcomes don't drift over time.
export const asOf = '2026-06-01'
function sample(
  number: number,
  name: string,
  scenario: string,
  street: string,
  occupation: string,
  employer: string,
  birthDate: string,
): OnboardingCase {
  const address = street + ', London, UK'
  return {
    id: 'ONB-' + number,
    name,
    scenario,
    birthDate,
    nationality: 'British',
    address,
    occupation,
    employer,
    account: 'Personal current account',
    documents: {
      passport: { id: 'SYN-' + number, name, birthDate, expires: '2029-04-12' },
      utilityBill: { address, issued: '2026-05-09' },
      payslip: { employer, issued: '2026-05-25' },
    },
    risk: { watchlist: 'clear', pep: false, unusualActivity: false },
  }
}
const clean = sample(
  1042,
  'Olivia Bennett',
  'Complete application',
  '24 Willow Lane',
  'Product designer',
  'Northstar Studio',
  '1992-03-14',
)
const mismatch = sample(
  1043,
  'Ethan Brooks',
  'Address mismatch',
  '8 Pebble Crescent',
  'Architect',
  'Arcbeam Works',
  '1987-10-05',
)
mismatch.documents.utilityBill!.address = '18 Pebble Crescent, London, UK'
const missing = sample(
  1044,
  'Priya Shah',
  'Missing payslip',
  '61 Amber Way',
  'Data analyst',
  'Pinefield Systems',
  '1995-07-21',
)
missing.documents.payslip = null
const blocked = sample(
  1045,
  'Lucas Hayes',
  'Confirmed watchlist match',
  '7 Lilac Grove',
  'Consultant',
  'Daycrest Design',
  '1980-11-03',
)
blocked.risk.watchlist = 'confirmed'
const flagged = sample(
  1046,
  'Maya Lewis',
  'Elevated risk',
  '3 Cloud Court',
  'Publisher',
  'Fablemark Media',
  '1986-09-27',
)
flagged.risk.pep = true
flagged.risk.unusualActivity = true
const retry = sample(
  1047,
  'Theo Chen',
  'Transient agent failure',
  '55 Meadow Rise',
  'Engineer',
  'Hexleaf Tech',
  '1991-02-12',
)
retry.simulation = 'retry'
const incomplete = sample(
  1048,
  'Isla Wells',
  'Incomplete agent output',
  '42 Drift Place',
  'Writer',
  'Asterwave Press',
  '1993-08-31',
)
incomplete.simulation = 'incomplete'

export const samples = [clean, mismatch, missing, blocked, flagged, retry, incomplete]
