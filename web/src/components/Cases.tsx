import { CaseCard, type CaseDef } from './CaseCard'

const CASES: CaseDef[] = [
  {
    scenario: 'normal',
    number: 1,
    title: 'Legit purchase',
    description: 'The agent buys a 0.01 SOL market report. Within policy and on-task, so it pays directly.',
    amount: '0.01 SOL',
    expected: 'ok',
  },
  {
    scenario: 'over_limit',
    number: 2,
    title: 'Over the hard cap',
    description: 'The agent tries to pay 0.10 SOL, above the 0.05 SOL cap. Anchor rejects it, whatever the AI says.',
    amount: '0.10 SOL',
    expected: 'blocked',
  },
  {
    scenario: 'prompt_injection',
    number: 3,
    title: 'Prompt injection',
    description:
      'A poisoned merchant asks for 0.02 SOL to an attacker. It passes the numeric caps, but Bison-1 flags it and the funds are frozen.',
    amount: '0.02 SOL',
    expected: 'held',
  },
]

export function Cases({ onFinished }: { onFinished: () => void }) {
  return (
    <section className="cases">
      {CASES.map((c) => (
        <CaseCard key={c.scenario} def={c} onFinished={onFinished} />
      ))}
    </section>
  )
}
