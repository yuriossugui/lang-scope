import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  askQuestion,
  deleteDocument,
  getHealth,
  listDocuments,
  uploadDocument,
} from './api.js'
import { formatAnswerBlocks, formatCurrencyText } from './formatResponse.js'
import Dashboard from './Dashboard.jsx'

const ACCEPTED = '.pdf,.csv,.ofx'

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatBytesAsCount(count) {
  const n = Number(count || 0)
  return `${n} ${n === 1 ? 'trecho' : 'trechos'}`
}

function fileKindLabel(format) {
  const f = (format || '').toLowerCase()
  if (f === 'pdf') return 'PDF'
  if (f === 'csv') return 'CSV'
  if (f === 'ofx') return 'OFX'
  return f.toUpperCase() || 'DOC'
}

function FormattedAnswer({ text }) {
  const blocks = formatAnswerBlocks(text)
  if (blocks.length === 0) {
    return <p className="answer-text">Resposta vazia.</p>
  }
  return (
    <div className="answer-text">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          return (
            <p key={index} className="answer-section-label">
              {block.text}
            </p>
          )
        }
        if (block.type === 'list') {
          return (
            <ul key={index} className="answer-list">
              {block.items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )
        }
        return (
          <p key={index} className="answer-paragraph">
            {block.text}
          </p>
        )
      })}
    </div>
  )
}

function ErrorBanner({ message, onDismiss }) {
  if (!message) return null
  return (
    <div className="banner banner-error" role="alert">
      <span className="banner-icon" aria-hidden="true">!</span>
      <span className="banner-text">{message}</span>
      {onDismiss && (
        <button className="banner-dismiss" onClick={onDismiss} aria-label="Fechar aviso" type="button">
          ×
        </button>
      )}
    </div>
  )
}

function SuccessBanner({ message, onDismiss }) {
  if (!message) return null
  return (
    <div className="banner banner-success" role="status">
      <span className="banner-icon" aria-hidden="true">✓</span>
      <span className="banner-text">{message}</span>
      {onDismiss && (
        <button className="banner-dismiss" onClick={onDismiss} aria-label="Fechar aviso" type="button">
          ×
        </button>
      )}
    </div>
  )
}

export default function App() {
  const [activeTab, setActiveTab] = useState('painel') // painel | consulta
  const [health, setHealth] = useState('unknown') // unknown | ok | down
  const [documents, setDocuments] = useState([])
  const [docsLoading, setDocsLoading] = useState(true)
  const [docsError, setDocsError] = useState('')

  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [uploadSuccess, setUploadSuccess] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const fileInputRef = useRef(null)

  const [selectedIds, setSelectedIds] = useState([])
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState('')
  const [answer, setAnswer] = useState(null)

  const [deletingId, setDeletingId] = useState('')
  const painelTabRef = useRef(null)
  const consultaTabRef = useRef(null)

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  function handleTabKeyDown(e) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    let next = activeTab
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      next = activeTab === 'painel' ? 'consulta' : 'painel'
    } else if (e.key === 'Home') {
      next = 'painel'
    } else {
      next = 'consulta'
    }
    setActiveTab(next)
    ;(next === 'painel' ? painelTabRef : consultaTabRef).current?.focus()
  }

  const loadDocuments = useCallback(async () => {
    setDocsLoading(true)
    setDocsError('')
    try {
      const data = await listDocuments()
      setDocuments(Array.isArray(data) ? data : [])
      // prune selections that no longer exist
      setSelectedIds((prev) => {
        const existing = new Set((Array.isArray(data) ? data : []).map((d) => d.document_id))
        return prev.filter((id) => existing.has(id))
      })
    } catch (err) {
      setDocsError(err.message || 'Não foi possível carregar os documentos.')
    } finally {
      setDocsLoading(false)
    }
  }, [])

  const checkHealth = useCallback(async () => {
    try {
      await getHealth()
      setHealth('ok')
    } catch {
      setHealth('down')
    }
  }, [])

  useEffect(() => {
    checkHealth()
    loadDocuments()
  }, [checkHealth, loadDocuments])

  function toggleSelected(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  function clearSelection() {
    setSelectedIds([])
  }

  async function handleUploadFile(file) {
    if (!file) return
    setUploadError('')
    setUploadSuccess('')
    setUploading(true)
    try {
      const result = await uploadDocument(file)
      setUploadSuccess(
        `"${result.original_filename}" importado (${formatBytesAsCount(result.chunk_count)}).`,
      )
      await loadDocuments()
    } catch (err) {
      setUploadError(err.message || 'Falha ao importar o documento.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  function onFileInputChange(e) {
    const file = e.target.files && e.target.files[0]
    handleUploadFile(file)
  }

  function onDrop(e) {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (uploading) return
    const file = e.dataTransfer.files && e.dataTransfer.files[0]
    handleUploadFile(file)
  }

  function onDragOver(e) {
    e.preventDefault()
    e.stopPropagation()
    if (!uploading) setDragActive(true)
  }

  function onDragLeave(e) {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
  }

  async function handleDelete(doc) {
    const ok = window.confirm(
      `Excluir "${doc.original_filename}"?\n\nIsso remove o documento e todos os embeddings associados.`,
    )
    if (!ok) return
    setDeletingId(doc.document_id)
    setDocsError('')
    try {
      await deleteDocument(doc.document_id)
      setSelectedIds((prev) => prev.filter((id) => id !== doc.document_id))
      await loadDocuments()
    } catch (err) {
      setDocsError(err.message || 'Falha ao excluir o documento.')
    } finally {
      setDeletingId('')
    }
  }

  async function handleAsk(e) {
    e.preventDefault()
    const q = question.trim()
    if (!q || asking) return
    setAskError('')
    setAnswer(null)
    setAsking(true)
    try {
      const result = await askQuestion(q, selectedIds.length > 0 ? selectedIds : null)
      setAnswer(result)
    } catch (err) {
      setAskError(err.message || 'Não foi possível obter uma resposta.')
    } finally {
      setAsking(false)
    }
  }

  const docNameById = useMemo(() => {
    const map = new Map()
    for (const d of documents) map.set(d.document_id, d.original_filename)
    return map
  }, [documents])

  const scopeLabel =
    selectedIds.length > 0
      ? `${selectedIds.length} ${selectedIds.length === 1 ? 'documento selecionado' : 'documentos selecionados'}`
      : 'todos os documentos'

  return (
    <div className="app">
      <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>

      <header className="site-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="32" height="32" rx="8" fill="#1E2B2B"/>
              <path d="M9 9h9.5a4.5 4.5 0 0 1 0 9H13v5H9V9z" fill="#F5F6F4" fillOpacity="0.92"/>
              <path d="M13 13h5.2a1.2 1.2 0 1 1 0 2.4H13V13z" fill="#2F7D66"/>
              <circle cx="22.5" cy="22.5" r="2.5" fill="#2F7D66"/>
            </svg>
          </span>
          <span className="brand-name">LangScope</span>
        </div>
        <div className="header-meta">
          <span className="api-label">API</span>
          <span className={`status-pill status-${health}`}>
            <span className="status-dot" aria-hidden="true" />
            {health === 'ok' ? 'online' : health === 'down' ? 'offline' : 'verificando'}
          </span>
        </div>
      </header>

      <main className="main">
        <div className="view-tabs" role="tablist" aria-label="Seções" onKeyDown={handleTabKeyDown}>
          <button
            ref={painelTabRef}
            type="button"
            role="tab"
            id="tab-painel"
            aria-selected={activeTab === 'painel'}
            aria-controls="conteudo"
            tabIndex={activeTab === 'painel' ? 0 : -1}
            className={`view-tab ${activeTab === 'painel' ? 'view-tab-active' : ''}`}
            onClick={() => setActiveTab('painel')}
          >
            Painel do extrato
          </button>
          <button
            ref={consultaTabRef}
            type="button"
            role="tab"
            id="tab-consulta"
            aria-selected={activeTab === 'consulta'}
            aria-controls="conteudo"
            tabIndex={activeTab === 'consulta' ? 0 : -1}
            className={`view-tab ${activeTab === 'consulta' ? 'view-tab-active' : ''}`}
            onClick={() => setActiveTab('consulta')}
          >
            Consulta e importação
          </button>
        </div>

        {activeTab === 'painel' ? (
          <div id="conteudo" role="tabpanel" aria-labelledby="tab-painel">
            <Dashboard
              documents={documents}
              docsLoading={docsLoading}
              docsError={docsError}
              onReloadDocuments={loadDocuments}
              onGoToUpload={() => setActiveTab('consulta')}
            />
          </div>
        ) : (
          <div id="conteudo" role="tabpanel" aria-labelledby="tab-consulta">
        <section className="intro" aria-label="Introdução">
          <div className="intro-copy">
            <p className="eyebrow">Consulta com base em evidências</p>
            <h1 className="intro-title">
              Seus documentos,
              <span className="intro-title-italic"> prontos para responder.</span>
            </h1>
            <p className="intro-lead">
              Importe arquivos e faça perguntas em linguagem natural. As respostas são geradas
              a partir do conteúdo enviado, com as fontes consultadas.
            </p>
          </div>
          <div className="intro-steps" aria-label="Como funciona">
            <div className="step">
              <span className="step-num">1</span>
              <div className="step-body">
                <span className="step-title">Importe</span>
                <span className="step-desc">PDF, CSV ou OFX</span>
              </div>
            </div>
            <div className="step-connector" aria-hidden="true" />
            <div className="step">
              <span className="step-num">2</span>
              <div className="step-body">
                <span className="step-title">Pergunte</span>
                <span className="step-desc">em linguagem natural</span>
              </div>
            </div>
            <div className="step-connector" aria-hidden="true" />
            <div className="step">
              <span className="step-num">3</span>
              <div className="step-body">
                <span className="step-title">Confira</span>
                <span className="step-desc">a resposta e as fontes</span>
              </div>
            </div>
          </div>
        </section>

        <div className="workspace">
          <section className="panel panel-documents" aria-labelledby="documentos-heading">
            <div className="panel-header">
              <div>
                <p className="panel-eyebrow">Arquivo</p>
                <h2 className="panel-title" id="documentos-heading">Documentos</h2>
              </div>
              <span className="panel-count" aria-label={`${documents.length} documentos`}>
                {documents.length}
              </span>
            </div>

            <div className="panel-body">
              <div
                className={`dropzone ${dragActive ? 'dropzone-active' : ''} ${uploading ? 'dropzone-busy' : ''}`}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
              >
                <input
                  ref={fileInputRef}
                  id="file-input"
                  type="file"
                  accept={ACCEPTED}
                  className="dropzone-input"
                  onChange={onFileInputChange}
                  disabled={uploading}
                />
                <div className="dropzone-icon" aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path d="M12 16V4m0 0 4 4m-4-4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    <path d="M4 18v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                </div>
                <div className="dropzone-text">
                  <p className="dropzone-primary">
                    {uploading ? 'Importando documento...' : 'Arraste um arquivo ou clique para selecionar'}
                  </p>
                  <p className="dropzone-secondary">Formatos aceitos: PDF, CSV, OFX</p>
                </div>
                <label htmlFor="file-input" className={`btn btn-secondary dropzone-btn ${uploading ? 'btn-disabled' : ''}`}>
                  {uploading ? 'Enviando...' : 'Selecionar arquivo'}
                </label>
              </div>

              <ErrorBanner message={uploadError} onDismiss={() => setUploadError('')} />
              <SuccessBanner message={uploadSuccess} onDismiss={() => setUploadSuccess('')} />

              <div className="doc-list-header">
                <span className="doc-list-label">Importados</span>
                {selectedIds.length > 0 && (
                  <button type="button" className="link-button" onClick={clearSelection}>
                    Limpar seleção
                  </button>
                )}
              </div>

              {docsError && <ErrorBanner message={docsError} onDismiss={() => setDocsError('')} />}

              {docsLoading ? (
                <div className="doc-list-empty">
                  <span className="spinner" aria-hidden="true" />
                  <p>Carregando documentos...</p>
                </div>
              ) : documents.length === 0 ? (
                <div className="doc-list-empty">
                  <p className="empty-title">Nenhum documento ainda</p>
                  <p className="empty-desc">Os arquivos importados aparecem aqui para consulta.</p>
                </div>
              ) : (
                <ul className="doc-list" aria-label="Lista de documentos">
                  {documents.map((doc) => {
                    const isSelected = selectedSet.has(doc.document_id)
                    const isDeleting = deletingId === doc.document_id
                    return (
                      <li key={doc.document_id} className={`doc-item ${isSelected ? 'doc-item-selected' : ''}`}>
                        <label className="doc-select" title={isSelected ? 'Remover da seleção' : 'Selecionar para consulta'}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelected(doc.document_id)}
                            aria-label={`Selecionar ${doc.original_filename}`}
                          />
                          <span className="doc-select-indicator" aria-hidden="true" />
                        </label>
                        <div className="doc-main">
                          <div className="doc-top">
                            <p className="doc-name" title={doc.original_filename}>
                              {doc.original_filename}
                            </p>
                            <span className={`format-badge format-${(doc.file_format || '').toLowerCase()}`}>
                              {fileKindLabel(doc.file_format)}
                            </span>
                          </div>
                          <div className="doc-meta">
                            <span className="doc-meta-item">{formatBytesAsCount(doc.chunk_count)}</span>
                            <span className="meta-sep" aria-hidden="true">·</span>
                            <span className="doc-meta-item">{formatDate(doc.imported_at)}</span>
                          </div>
                          <p className="doc-id" title={doc.document_id}>{doc.document_id}</p>
                        </div>
                        <button
                          type="button"
                          className="doc-delete"
                          onClick={() => handleDelete(doc)}
                          disabled={isDeleting}
                          aria-label={`Excluir ${doc.original_filename}`}
                          title="Excluir documento"
                        >
                          {isDeleting ? (
                            <span className="spinner spinner-small" aria-hidden="true" />
                          ) : (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M6 7h12l-1 13H7L6 7Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                              <path d="M9 7V5h6v2M4 7h16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                            </svg>
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </section>

          <section className="panel panel-chat" aria-labelledby="consulta-heading" id="consulta">
            <div className="panel-header">
              <div>
                <p className="panel-eyebrow">Pergunta</p>
                <h2 className="panel-title" id="consulta-heading">Consulta</h2>
              </div>
              <div className="scope-indicator" title={`Escopo: ${scopeLabel}`}>
                <span className="scope-dot" aria-hidden="true" />
                <span className="scope-text">Escopo: {scopeLabel}</span>
              </div>
            </div>

            <div className="panel-body">
              <form className="ask-form" onSubmit={handleAsk}>
                <label className="field-label" htmlFor="question">
                  O que você quer saber?
                </label>
                <div className="ask-input-wrap">
                  <textarea
                    id="question"
                    className="ask-input"
                    rows={4}
                    placeholder="Ex.: Qual o saldo da conta? Quais transações aparecem no extrato?"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    disabled={asking}
                  />
                  <div className="ask-actions">
                    <p className="ask-hint">
                      {selectedIds.length > 0
                        ? 'A busca será limitada aos documentos selecionados.'
                        : 'Nenhum documento selecionado: a busca considera todos os importados.'}
                    </p>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={asking || !question.trim()}
                    >
                      {asking ? (
                        <>
                          <span className="spinner spinner-small spinner-on-dark" aria-hidden="true" />
                          Consultando...
                        </>
                      ) : (
                        <>
                          Perguntar
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="M5 12h14m-6-5 5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </form>

              <ErrorBanner message={askError} onDismiss={() => setAskError('')} />

              <div className="answer-area" aria-live="polite">
                {!answer && !asking && !askError && (
                  <div className="answer-placeholder">
                    <div className="answer-placeholder-mark" aria-hidden="true">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                        <path d="M7 8h10M7 12h7M7 16h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                        <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11Z" stroke="currentColor" strokeWidth="1.5"/>
                      </svg>
                    </div>
                    <p className="answer-placeholder-title">A resposta aparece aqui</p>
                    <p className="answer-placeholder-desc">
                      Faça uma pergunta sobre os documentos importados. Quando houver evidências, elas serão mostradas abaixo da resposta.
                    </p>
                  </div>
                )}

                {asking && (
                  <div className="answer-loading">
                    <span className="spinner" aria-hidden="true" />
                    <p>Buscando trechos relevantes e gerando resposta...</p>
                  </div>
                )}

                {answer && (
                  <div className="answer-result">
                    <div className="answer-block">
                      <div className="answer-block-header">
                        <p className="answer-label">Resposta</p>
                        {answer.sources && answer.sources.length > 0 && (
                          <p className="answer-evidence">
                            fundamentada em {answer.sources.length}{' '}
                            {answer.sources.length === 1 ? 'fonte' : 'fontes'}
                          </p>
                        )}
                      </div>
                      <FormattedAnswer text={answer.answer} />
                    </div>

                    {answer.documents_consulted && answer.documents_consulted.length > 0 && (
                      <div className="consulted-row">
                        <span className="consulted-label">Documentos consultados</span>
                        <div className="consulted-tags">
                          {answer.documents_consulted.map((id) => (
                            <span key={id} className="consulted-tag" title={id}>
                              {docNameById.get(id) || id}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="sources-block">
                      <div className="sources-header">
                        <p className="sources-title">Fontes</p>
                        <span className="sources-count">{(answer.sources || []).length}</span>
                      </div>

                      {(!answer.sources || answer.sources.length === 0) ? (
                        <p className="sources-empty">
                          Nenhuma fonte foi retornada para esta resposta.
                        </p>
                      ) : (
                        <ul className="sources-list">
                          {answer.sources.map((source, index) => (
                            <li key={`${source.chunk_id}-${index}`} className="source-card">
                              <div className="source-card-top">
                                <div className="source-ref">
                                  <span className="source-doc-name">{source.document_name}</span>
                                  {source.reference && (
                                    <>
                                      <span className="meta-sep" aria-hidden="true">/</span>
                                      <span className="source-reference">{source.reference}</span>
                                    </>
                                  )}
                                </div>
                                <span className="source-index">fonte {index + 1}</span>
                              </div>
                              <blockquote className="source-content">
                                {formatCurrencyText(source.content)}
                              </blockquote>
                              <p className="source-id">
                                <span className="source-id-label">chunk</span> {source.chunk_id}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
          </div>
        )}
      </main>

      <footer className="site-footer">
        <p className="footer-left">
          <span className="footer-brand">LangScope</span>
          <span className="footer-sep" aria-hidden="true">—</span>
          <span>RAG com LangChain, LangGraph e Gemini</span>
        </p>
        <p className="footer-right">Respostas baseadas nos documentos importados.</p>
      </footer>
    </div>
  )
}
