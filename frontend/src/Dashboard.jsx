import { useEffect, useMemo, useState } from 'react'
import { getDocumentTransactions } from './api.js'
import {
  buildDashboard,
  formatBrl,
  formatDayLabel,
  formatPeriod,
} from './dashboardData.js'

function formatDateBR(iso) {
  if (!iso) return '—'
  const parts = iso.split('-')
  if (parts.length !== 3) return iso
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

/** Signature element: a proportional "statement tape" of daily inflows/outflows. */
function StatementTape({ daily }) {
  const [activeIndex, setActiveIndex] = useState(null)
  const max = Math.max(1, ...daily.flatMap((d) => [d.credit, d.debit]))
  const active = activeIndex != null ? daily[activeIndex] : null

  if (daily.length === 0) return null

  return (
    <div className="tape-block">
      <div className="tape-header">
        <p className="tape-eyebrow">Fita do extrato</p>
        <p className="tape-caption" aria-live="polite">
          {active ? (
            <>
              <span className="tape-caption-date">{formatDateBR(active.date)}</span>
              <span className="tape-caption-in">entradas {formatBrl(active.credit)}</span>
              <span className="tape-caption-out">saídas {formatBrl(active.debit)}</span>
            </>
          ) : (
            'Passe o cursor sobre um dia para ver os valores'
          )}
        </p>
      </div>
      <div className="tape">
        <div className="tape-rule" aria-hidden="true" />
        {daily.map((day, index) => (
          <button
            key={day.date}
            type="button"
            className={`tape-day ${activeIndex === index ? 'tape-day-active' : ''}`}
            onMouseEnter={() => setActiveIndex(index)}
            onMouseLeave={() => setActiveIndex(null)}
            onFocus={() => setActiveIndex(index)}
            onBlur={() => setActiveIndex(null)}
            aria-label={`${formatDateBR(day.date)}: entradas ${formatBrl(day.credit)}, saídas ${formatBrl(day.debit)}`}
          >
            <span className="tape-upper">
              {day.credit > 0 && (
                <span
                  className="tape-bar tape-bar-in"
                  style={{ height: `${Math.max(4, (day.credit / max) * 100)}%` }}
                />
              )}
            </span>
            <span className="tape-lower">
              {day.debit > 0 && (
                <span
                  className="tape-bar tape-bar-out"
                  style={{ height: `${Math.max(4, (day.debit / max) * 100)}%` }}
                />
              )}
            </span>
          </button>
        ))}
      </div>
      <div className="tape-axis">
        <span>{formatDayLabel(daily[0].date)}</span>
        <span>{formatDayLabel(daily[daily.length - 1].date)}</span>
      </div>
    </div>
  )
}

/** Grouped daily bars: credits above baseline, debits below. */
function DailyFlowChart({ daily }) {
  const max = Math.max(1, ...daily.flatMap((d) => [d.credit, d.debit]))
  const width = 700
  const height = 220
  const baseline = 104
  const amplitude = 78
  const padLeft = 104
  const padRight = 20
  const plotWidth = width - padLeft - padRight
  const slot = plotWidth / Math.max(daily.length, 1)
  const barWidth = Math.max(4, Math.min(18, slot * 0.3))

  return (
    <svg
      className="flow-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Gráfico de entradas e saídas por dia"
      preserveAspectRatio="xMidYMid meet"
    >
      <title>Fluxo diário</title>
      <desc>Entradas em verde e saídas em vinho para cada dia do extrato.</desc>

      {/* Reference lines */}
      {[0.5, 1].map((ratio) => (
        <g key={ratio}>
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={baseline - amplitude * ratio}
            y2={baseline - amplitude * ratio}
            className="chart-rule"
          />
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={baseline + amplitude * ratio}
            y2={baseline + amplitude * ratio}
            className="chart-rule"
          />
          <text x={padLeft - 10} y={baseline - amplitude * ratio + 4} className="chart-axis-label" textAnchor="end">
            {formatBrl(max * ratio).replace(/,00$/, '')}
          </text>
          <text x={padLeft - 10} y={baseline + amplitude * ratio + 4} className="chart-axis-label" textAnchor="end">
            {formatBrl(max * ratio).replace(/,00$/, '')}
          </text>
        </g>
      ))}
      <line x1={padLeft} x2={width - padRight} y1={baseline} y2={baseline} className="chart-baseline" />

      {daily.map((day, i) => {
        const center = padLeft + slot * (i + 0.5)
        const inH = (day.credit / max) * amplitude
        const outH = (day.debit / max) * amplitude
        const showLabel = daily.length <= 14 || i % 2 === 0
        return (
          <g key={day.date}>
            {day.credit > 0 && (
              <rect
                x={center - barWidth - 1}
                y={baseline - inH}
                width={barWidth}
                height={inH}
                className="chart-bar-in"
              >
                <title>{`${formatDateBR(day.date)} · entradas ${formatBrl(day.credit)}`}</title>
              </rect>
            )}
            {day.debit > 0 && (
              <rect
                x={center + 1}
                y={baseline}
                width={barWidth}
                height={outH}
                className="chart-bar-out"
              >
                <title>{`${formatDateBR(day.date)} · saídas ${formatBrl(day.debit)}`}</title>
              </rect>
            )}
            {showLabel && (
              <text x={center} y={height - 12} className="chart-axis-label" textAnchor="middle">
                {formatDayLabel(day.date)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function TopExpensesChart({ items, totalOut }) {
  const max = Math.max(1, ...items.map((i) => i.amount))
  if (items.length === 0) {
    return <p className="chart-empty">Nenhuma saída identificada neste extrato.</p>
  }
  return (
    <ul className="expense-ranking">
      {items.map((item) => (
        <li key={item.description} className="expense-row">
          <div className="expense-top">
            <span className="expense-label" title={item.description}>
              {item.description}
            </span>
            <span className="expense-value">{formatBrl(item.amount)}</span>
          </div>
          <div className="expense-track">
            <span
              className="expense-fill"
              style={{ width: `${(item.amount / max) * 100}%` }}
            />
          </div>
          <span className="expense-share">
            {totalOut > 0 ? `${Math.round((item.amount / totalOut) * 100)}% das saídas` : ''}
          </span>
        </li>
      ))}
    </ul>
  )
}

function KpiCard({ label, value, detail, tone = 'default' }) {
  return (
    <div className={`kpi-card kpi-${tone}`}>
      <p className="kpi-label">{label}</p>
      <p className="kpi-value">{value}</p>
      <p className="kpi-detail">{detail}</p>
    </div>
  )
}

export default function Dashboard({
  documents,
  docsLoading,
  docsError,
  onGoToUpload,
  onReloadDocuments,
}) {
  const [selectedId, setSelectedId] = useState('')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (documents.length === 0) {
      setSelectedId('')
      setData(null)
      return
    }
    if (!documents.some((d) => d.document_id === selectedId)) {
      setSelectedId(documents[0].document_id)
    }
  }, [documents, selectedId])

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    setLoading(true)
    setError('')
    getDocumentTransactions(selectedId)
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || 'Não foi possível carregar as transações do extrato.')
          setData(null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedId])

  const dashboard = useMemo(
    () => buildDashboard(data?.transactions || []),
    [data],
  )
  const { kpis, daily, topExpenses, sortedTransactions } = dashboard

  const debitCount = (data?.transactions || []).filter((t) => t.type === 'DÉBITO').length
  const creditCount = (data?.transactions || []).filter((t) => t.type === 'CRÉDITO').length
  const period = kpis.periodStart
    ? kpis.periodEnd && kpis.periodEnd !== kpis.periodStart
      ? `${formatPeriod(kpis.periodStart)} – ${formatPeriod(kpis.periodEnd)}`
      : formatPeriod(kpis.periodStart)
    : 'Sem datas identificadas'

  return (
    <section className="dashboard" aria-labelledby="dashboard-heading">
      <div className="dashboard-head">
        <div>
          <p className="eyebrow">Visão do extrato</p>
          <h1 className="intro-title" id="dashboard-heading">
            Para onde foi o <span className="intro-title-italic">seu dinheiro.</span>
          </h1>
          <p className="intro-lead">
            KPIs e movimentações calculados diretamente dos lançamentos do extrato importado.
          </p>
        </div>
        <div className="dashboard-controls">
          <label className="field-label" htmlFor="statement-select">
            Extrato
          </label>
          <select
            id="statement-select"
            className="statement-select"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            disabled={documents.length === 0}
          >
            {documents.length === 0 && <option value="">Nenhum extrato</option>}
            {documents.map((doc) => (
              <option key={doc.document_id} value={doc.document_id}>
                {doc.original_filename}
              </option>
            ))}
          </select>
          <p className="dashboard-period">
            {data ? period : '—'}
            {data ? ` · ${data.transactions.length} lançamentos` : ''}
          </p>
        </div>
      </div>

      {docsLoading || loading ? (
        <div className="dashboard-state">
          <span className="spinner" aria-hidden="true" />
          <p>Lendo os lançamentos do extrato...</p>
        </div>
      ) : docsError || error ? (
        <div className="dashboard-state">
          <p className="empty-title">Não foi possível exibir o painel</p>
          <p className="empty-desc">{docsError || error}</p>
          <button type="button" className="btn btn-secondary" onClick={onReloadDocuments}>
            Tentar novamente
          </button>
        </div>
      ) : !data ? (
        <div className="dashboard-state">
          <p className="empty-title">Importe um extrato para começar</p>
          <p className="empty-desc">
            Envie um arquivo OFX, CSV ou PDF do aplicativo do banco para ver os indicadores e gráficos.
          </p>
          <button type="button" className="btn btn-primary" onClick={onGoToUpload}>
            Ir para importação
          </button>
        </div>
      ) : data.transactions.length === 0 ? (
        <div className="dashboard-state">
          <p className="empty-title">Nenhum lançamento reconhecido</p>
          <p className="empty-desc">
            O extrato foi importado, mas não encontramos linhas com valores de transação para montar o painel.
          </p>
          <button type="button" className="btn btn-secondary" onClick={onGoToUpload}>
            Ver documentos
          </button>
        </div>
      ) : (
        <>
          <StatementTape daily={daily} />

          <div className="kpi-grid">
            <KpiCard
              label="Saídas"
              value={formatBrl(kpis.totalOut)}
              detail={`${debitCount} ${debitCount === 1 ? 'débito' : 'débitos'} no período`}
              tone="debit"
            />
            <KpiCard
              label="Entradas"
              value={formatBrl(kpis.totalIn)}
              detail={`${creditCount} ${creditCount === 1 ? 'crédito' : 'créditos'} no período`}
              tone="credit"
            />
            <KpiCard
              label="Saldo do período"
              value={formatBrl(kpis.balance)}
              detail="Entradas menos saídas"
              tone={kpis.balance < 0 ? 'debit' : 'default'}
            />
            <KpiCard
              label="Lançamentos"
              value={String(kpis.count)}
              detail={period}
              tone="default"
            />
          </div>

          <div className="chart-grid">
            <div className="panel chart-panel">
              <div className="panel-header">
                <div>
                  <p className="panel-eyebrow">Movimentação</p>
                  <h2 className="panel-title">Fluxo diário</h2>
                </div>
                <div className="chart-legend" aria-hidden="true">
                  <span className="legend-item">
                    <span className="legend-swatch legend-in" /> Entradas
                  </span>
                  <span className="legend-item">
                    <span className="legend-swatch legend-out" /> Saídas
                  </span>
                </div>
              </div>
              <div className="panel-body">
                <DailyFlowChart daily={daily} />
              </div>
            </div>

            <div className="panel chart-panel">
              <div className="panel-header">
                <div>
                  <p className="panel-eyebrow">Concentração</p>
                  <h2 className="panel-title">Maiores saídas</h2>
                </div>
              </div>
              <div className="panel-body">
                <TopExpensesChart items={topExpenses} totalOut={kpis.totalOut} />
              </div>
            </div>
          </div>

          <div className="panel ledger-panel">
            <div className="panel-header">
              <div>
                <p className="panel-eyebrow">Detalhamento</p>
                <h2 className="panel-title">Lançamentos</h2>
              </div>
              <span className="panel-count">{sortedTransactions.length}</span>
            </div>
            <div className="table-scroll">
              <table className="ledger-table">
                <caption className="sr-only">
                  Lançamentos do extrato {data.original_filename}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Data</th>
                    <th scope="col">Descrição</th>
                    <th scope="col">Valor</th>
                    <th scope="col">Registro</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedTransactions.map((tx, index) => {
                    const isDebit = tx.type === 'DÉBITO'
                    return (
                      <tr key={`${tx.transaction_id}-${index}`}>
                        <td className="ledger-date">{formatDateBR(tx.date)}</td>
                        <td className="ledger-description">{tx.description}</td>
                        <td className={`ledger-amount ${isDebit ? 'amount-debit' : 'amount-credit'}`}>
                          {formatBrl(tx.amount)} {isDebit ? 'DÉBITO' : 'CRÉDITO'}
                        </td>
                        <td className="ledger-record" title={tx.transaction_id}>
                          {tx.transaction_id}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
