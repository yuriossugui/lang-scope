import { formatBrl } from './formatResponse.js'

export { formatBrl }

export function formatDayLabel(iso) {
  if (!iso) return 'Sem data'
  const parts = iso.split('-')
  if (parts.length !== 3) return iso
  return `${parts[2]}/${parts[1]}`
}

export function formatPeriod(iso) {
  if (!iso) return ''
  const parts = iso.split('-')
  if (parts.length !== 3) return iso
  return `${parts[2]} ${monthShort(parts[1])} ${parts[0]}`
}

function monthShort(mm) {
  const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
  return months[Number(mm) - 1] || mm
}

/** Aggregate raw statement transactions into dashboard metrics and series. */
export function buildDashboard(transactions = []) {
  const byDay = new Map()
  const byDescription = new Map()
  let totalIn = 0
  let totalOut = 0

  for (const tx of transactions) {
    const amount = Math.abs(Number(tx.amount) || 0)
    const isCredit = (tx.type || '').toUpperCase().includes('CRÉDITO') || Number(tx.signed_amount) > 0
    const dayKey = tx.date || 'Sem data'
    if (!byDay.has(dayKey)) {
      byDay.set(dayKey, { date: dayKey, credit: 0, debit: 0, count: 0 })
    }
    const day = byDay.get(dayKey)
    day.count += 1
    if (isCredit) {
      day.credit += amount
      totalIn += amount
    } else {
      day.debit += amount
      totalOut += amount
      const label = tx.description || 'Sem descrição'
      byDescription.set(label, (byDescription.get(label) || 0) + amount)
    }
  }

  const daily = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date))
  const topExpenses = [...byDescription.entries()]
    .map(([description, amount]) => ({ description, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6)

  const dated = daily.map((d) => d.date).filter((d) => d !== 'Sem data')
  const sortedTransactions = [...transactions].sort((a, b) =>
    (b.date || '').localeCompare(a.date || ''),
  )

  return {
    kpis: {
      totalIn,
      totalOut,
      balance: totalIn - totalOut,
      count: transactions.length,
      periodStart: dated[0] || null,
      periodEnd: dated[dated.length - 1] || null,
      largestExpense: topExpenses[0] || null,
    },
    daily,
    topExpenses,
    sortedTransactions,
  }
}
