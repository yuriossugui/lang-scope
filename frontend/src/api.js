/**
 * API client for the LangScope backend.
 * Uses same-origin paths by default so the Vite dev proxy (or a production
 * reverse proxy) can forward requests to the FastAPI server.
 */
const API_BASE = import.meta.env.VITE_API_BASE_URL || ''

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || ''
  const isJson = contentType.includes('application/json')
  const data = isJson ? await response.json() : await response.text()

  if (!response.ok) {
    const message =
      (isJson && data && (data.error || data.detail || data.message)) ||
      `Erro na requisição (${response.status})`
    const error = new Error(typeof message === 'string' ? message : JSON.stringify(message))
    error.status = response.status
    error.data = data
    throw error
  }
  return data
}

export async function getHealth() {
  const res = await fetch(`${API_BASE}/health`)
  return parseResponse(res)
}

export async function listDocuments() {
  const res = await fetch(`${API_BASE}/documents/`)
  return parseResponse(res)
}

export async function getDocument(documentId) {
  const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(documentId)}`)
  return parseResponse(res)
}

export async function uploadDocument(file) {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(`${API_BASE}/documents/upload`, {
    method: 'POST',
    body: form,
  })
  return parseResponse(res)
}

export async function getDocumentTransactions(documentId) {
  const res = await fetch(
    `${API_BASE}/documents/${encodeURIComponent(documentId)}/transactions`,
  )
  return parseResponse(res)
}

export async function deleteDocument(documentId) {
  const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
  })
  return parseResponse(res)
}

export async function askQuestion(question, documentIds = null) {
  const body = { question }
  if (documentIds && documentIds.length > 0) {
    body.document_ids = documentIds
  }
  const res = await fetch(`${API_BASE}/chat/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return parseResponse(res)
}
