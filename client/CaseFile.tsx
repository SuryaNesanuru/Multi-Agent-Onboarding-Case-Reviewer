import { useState } from 'react'
import {
  BadgeCheck,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleMinus,
  FileText,
  Flag,
  FolderOpen,
  IdCard,
  MapPin,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import type { OnboardingCase } from '../shared/contracts'
import { Modal } from './ui'

const date = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

export function CaseFile({
  profile,
  cases,
  select,
  busy,
}: {
  profile: OnboardingCase
  cases: OnboardingCase[]
  select: (id: string) => void
  busy: boolean
}) {
  const [picker, setPicker] = useState(false)
  const [doc, setDoc] = useState<string>()
  const { passport, utilityBill, payslip } = profile.documents
  const { watchlist, pep, unusualActivity } = profile.risk
  const docs = [
    {
      name: 'Passport',
      icon: IdCard,
      entries: passport && [
        ['Document ID', passport.id],
        ['Full name', passport.name],
        ['Date of birth', date(passport.birthDate)],
        ['Expires', date(passport.expires)],
      ],
    },
    {
      name: 'Utility bill',
      icon: FileText,
      entries: utilityBill && [
        ['Address', utilityBill.address],
        ['Issued', date(utilityBill.issued)],
      ],
    },
    {
      name: 'Payslip',
      icon: FileText,
      entries: payslip && [
        ['Employer', payslip.employer],
        ['Issued', date(payslip.issued)],
      ],
    },
  ]
  const details = docs.find((d) => d.name === doc)
  return (
    <aside className="card casefile">
      <div className="card-head">
        <h2>
          <FolderOpen /> Case details
        </h2>
        <button
          className="case-switch"
          onClick={() => setPicker(true)}
          disabled={busy}
          aria-label={'Select case, current case ' + profile.id}
        >
          {profile.id} <ChevronDown />
        </button>
      </div>
      <div className="file-body">
        <div className="customer line">
          <span className="avatar">
            {profile.name
              .split(' ')
              .map((part) => part[0])
              .join('')}
          </span>
          <div>
            <h3>{profile.name}</h3>
            <p>{profile.account}</p>
          </div>
        </div>
        <dl>
          {(
            [
              [CalendarDays, 'Date of birth', date(profile.birthDate)],
              [Flag, 'Nationality', profile.nationality],
              [MapPin, 'Address', profile.address],
              [BriefcaseBusiness, 'Occupation', profile.occupation],
              [Building2, 'Employer', profile.employer],
            ] as const
          ).map(([Icon, label, value]) => (
            <div className="pair" key={label}>
              <dt>
                <Icon />
                {label}
              </dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <section>
          <h4>Supporting documents</h4>
          {docs.map(({ name, icon: Icon, entries }) => (
            <button key={name} className="doc" disabled={!entries} onClick={() => setDoc(name)}>
              <Icon />
              {name}
              <span className={entries ? 'provided' : 'missing'}>
                {entries ? <CircleCheck /> : <CircleMinus />}
                {entries ? 'Provided' : 'Missing'}
              </span>
              <ChevronRight />
            </button>
          ))}
        </section>
        <section>
          <h4>Risk indicators</h4>
          {(
            [
              [
                ShieldCheck,
                'Watchlist match',
                watchlist !== 'clear',
                watchlist === 'clear' ? 'None' : watchlist === 'possible' ? 'Possible' : 'Confirmed',
              ],
              [BadgeCheck, 'Politically exposed', pep, pep ? 'Yes' : 'No'],
              [TriangleAlert, 'Unusual activity', unusualActivity, unusualActivity ? 'Yes' : 'No'],
            ] as const
          ).map(([Icon, label, alert, value]) => (
            <div key={label} className="pair">
              <span>
                <Icon />
                {label}
              </span>
              <b className={alert ? 'warning' : ''}>{value}</b>
            </div>
          ))}
        </section>
      </div>
      {picker && (
        <Modal title="Select a synthetic case" close={() => setPicker(false)}>
          <div className="picker">
            {cases.map((c) => (
              <button
                key={c.id}
                className={profile.id === c.id ? 'selected' : ''}
                onClick={() => {
                  select(c.id)
                  setPicker(false)
                }}
              >
                <span className="code">{c.id}</span>
                <div>
                  <strong>{c.name}</strong>
                  <p>{c.scenario}</p>
                </div>
                {profile.id === c.id && <Check />}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {details && (
        <Modal title={details.name} close={() => setDoc(undefined)}>
          {details.entries?.map(([key, value]) => (
            <div key={key} className="pair">
              <span>{key}</span>
              <b>{value}</b>
            </div>
          ))}
          <p className="hint">Synthetic evidence evaluated as of 1 June 2026.</p>
        </Modal>
      )}
    </aside>
  )
}
