import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'

type PolicyDocument = {
  document_id: string
  filename: string
  chunk_count: number
  page_count: number
  pages: number[]
}

type DocumentsResponse = {
  documents: PolicyDocument[]
  total_documents: number
}

type ApiMessage = {
  detail?: string
  message?: string
  filename?: string
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

async function getErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as ApiMessage
    if (typeof data.detail === 'string') return data.detail
    if (typeof data.message === 'string') return data.message
  } catch {
    // The response may not contain JSON.
  }
  return `Request failed with status ${response.status}.`
}

export default function PolicyDocuments() {
  const [documents, setDocuments] = useState<PolicyDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const loadDocuments = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE}/documents`)
      if (!response.ok) throw new Error(await getErrorMessage(response))
      const data = (await response.json()) as DocumentsResponse
      setDocuments(Array.isArray(data.documents) ? data.documents : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load policy documents.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments])

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFile) {
      setError('Choose a PDF file first.')
      return
    }
    if (!selectedFile.name.toLowerCase().endsWith('.pdf')) {
      setError('Only PDF files are supported.')
      return
    }

    setUploading(true)
    setError('')
    setNotice('')
    try {
      const formData = new FormData()
      formData.append('file', selectedFile)
      const response = await fetch(`${API_BASE}/upload`, {
        method: 'POST',
        body: formData,
      })
      if (!response.ok) throw new Error(await getErrorMessage(response))
      const data = (await response.json()) as ApiMessage
      setNotice(data.message || `${selectedFile.name} was uploaded successfully.`)
      setSelectedFile(null)
      if (fileInput.current) fileInput.current.value = ''
      await loadDocuments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload the PDF.')
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(document: PolicyDocument) {
    const confirmed = window.confirm(
      `Delete "${document.filename}"? Its indexed text chunks and cached answers based on this document will also be removed. This cannot be undone.`,
    )
    if (!confirmed) return

    setDeletingId(document.document_id)
    setError('')
    setNotice('')
    try {
      const response = await fetch(
        `${API_BASE}/documents/${encodeURIComponent(document.document_id)}`,
        { method: 'DELETE' },
      )
      if (!response.ok) throw new Error(await getErrorMessage(response))
      const data = (await response.json()) as {
        message?: string
        deleted_chunks?: number
        deleted_cached_answers?: number
      }
      setNotice(
        `${data.message || 'Document deleted.'} ${data.deleted_chunks ?? 0} indexed chunks removed.`,
      )
      await loadDocuments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the document.')
      // Refresh even after an error in case the server completed deletion
      // but the response was interrupted.
      await loadDocuments()
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section className="grid gap-5">
      <section className="panel overflow-hidden">
        <div className="section-head">
          <div>
            <h2>Upload an HR policy PDF</h2>
            <p>Documents are parsed, chunked, embedded, and indexed for the HR assistant.</p>
          </div>
          <span className="badge indigo">HR Admin</span>
        </div>
        <form onSubmit={handleUpload} className="grid gap-3 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-slate-700">
            Choose PDF
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              className="control block w-full font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:font-semibold file:text-indigo-800"
              onChange={event => {
                setSelectedFile(event.target.files?.[0] ?? null)
                setError('')
                setNotice('')
              }}
            />
          </label>
          <button type="submit" className="button primary" disabled={!selectedFile || uploading}>
            {uploading ? 'Uploading…' : 'Upload PDF'}
          </button>
        </form>
        <p className="px-5 pb-5 text-xs muted">
          The original PDF is processed in memory. VirtualHR stores its extracted text chunks and embeddings in ChromaDB, not a permanent copy of the PDF.
        </p>
      </section>

      <section className="panel overflow-hidden">
        <div className="section-head">
          <div>
            <h2>Uploaded policy documents</h2>
            <p>
              {documents.length} {documents.length === 1 ? 'document' : 'documents'} indexed in VirtualHR.
            </p>
          </div>
          <button type="button" className="button secondary" onClick={() => void loadDocuments()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh list'}
          </button>
        </div>

        {error && (
          <p role="alert" className="mx-5 mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mx-5 mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
            {notice}
          </p>
        )}

        {loading ? (
          <p className="px-5 pb-5 text-sm muted">Loading documents…</p>
        ) : documents.length === 0 ? (
          <div className="px-5 pb-6 text-sm muted">
            No policy documents have been uploaded yet. Upload a PDF above to get started.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {documents.map(document => (
              <li key={document.document_id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-800" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <path d="M14 2v6h6M8 13h8M8 17h8" />
                    </svg>
                  </span>
                  <div className="min-w-0">
                    <p className="break-all font-semibold text-slate-900">{document.filename}</p>
                    <p className="mt-1 text-xs muted">
                      {document.page_count} {document.page_count === 1 ? 'page' : 'pages'} · {document.chunk_count} indexed {document.chunk_count === 1 ? 'chunk' : 'chunks'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="button secondary border-red-200 text-red-700 hover:bg-red-50"
                  onClick={() => void handleDelete(document)}
                  disabled={deletingId !== null}
                  aria-label={`Delete ${document.filename}`}
                >
                  {deletingId === document.document_id ? 'Deleting…' : 'Delete'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}
