import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../lib/api.js'
import { useApp } from '../context/AppContext.jsx'
import PreferencesForm from '../components/PreferencesForm.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import { IconCheck, IconLink, IconUpload } from '../components/Icons.jsx'
import { formatBytes } from '../lib/format.js'

const DEFAULT_SETTINGS = {
  clipCount: 4,
  targetDuration: 30,
  language: 'auto',
  aspectRatio: '9:16',
  captionStyle: 'bold',
  topic: '',
}

export default function CreateProject() {
  const { t, errorText } = useApp()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const fileRef = useRef(null)

  const [tab, setTab] = useState(params.get('tab') === 'upload' ? 'upload' : 'link')
  const [url, setUrl] = useState(params.get('url') || '')
  const [validation, setValidation] = useState(null)
  const [validating, setValidating] = useState(false)
  const [file, setFile] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [title, setTitle] = useState('')
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const validate = async (value) => {
    const target = (value ?? url).trim()
    if (!target) return
    setValidating(true)
    setSubmitError('')
    try {
      const result = await api.validateSource(target)
      setValidation(result)
    } catch (err) {
      setValidation({
        state: 'IMPORT_FAILED',
        code: err.code || 'INTERNAL_ERROR',
        message: errorText(err),
      })
    } finally {
      setValidating(false)
    }
  }

  useEffect(() => {
    const initial = params.get('url')
    if (initial) validate(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pickFile = (nextFile) => {
    if (!nextFile) return
    setFile(nextFile)
    setSubmitError('')
    if (!title) setTitle(nextFile.name.replace(/\.[^.]+$/, ''))
  }

  const canStart =
    tab === 'link' ? validation?.state === 'MEDIA_AVAILABLE' : Boolean(file)

  const start = async () => {
    setSubmitting(true)
    setSubmitError('')
    try {
      let project
      if (tab === 'link') {
        project = await api.createFromLink({ url: url.trim(), title: title.trim(), settings })
      } else {
        const form = new FormData()
        form.append('file', file)
        form.append('title', title.trim())
        form.append('settings', JSON.stringify(settings))
        project = await api.createFromUpload(form)
      }
      navigate(`/projects/${project.id}`)
    } catch (err) {
      if (err instanceof ApiError && err.payload?.id) {
        navigate(`/projects/${err.payload.id}`)
        return
      }
      setSubmitError(errorText(err))
    } finally {
      setSubmitting(false)
    }
  }

  const metadata = validation?.metadata || {}

  return (
    <div className="page-stack">
      <header className="page-head">
        <div>
          <h1>{t('create.title')}</h1>
          <p className="page-sub">{t('create.subtitle')}</p>
        </div>
      </header>

      <div className="create-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>{t('create.source')}</h2>
          </div>

          <div className="tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'link'}
              className={`tab ${tab === 'link' ? 'is-active' : ''}`}
              onClick={() => setTab('link')}
            >
              <IconLink width={16} height={16} />
              {t('create.tabLink')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'upload'}
              className={`tab ${tab === 'upload' ? 'is-active' : ''}`}
              onClick={() => setTab('upload')}
            >
              <IconUpload width={16} height={16} />
              {t('create.tabUpload')}
            </button>
          </div>

          {tab === 'link' ? (
            <div className="source-pane">
              <div className="field">
                <label htmlFor="sourceUrl">{t('create.linkLabel')}</label>
                <div className="inline-field">
                  <input
                    id="sourceUrl"
                    type="url"
                    dir="ltr"
                    placeholder={t('create.linkPlaceholder')}
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      setValidation(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        validate()
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => validate()}
                    disabled={!url.trim() || validating}
                  >
                    {validating ? t('create.validating') : t('create.validate')}
                  </button>
                </div>
              </div>

              {validation && (
                <div className="availability" aria-live="polite">
                  <p className="availability-label">{t('create.availability')}</p>
                  {validation.state === 'MEDIA_AVAILABLE' ? (
                    <div className="availability-ok">
                      <span className="availability-icon">
                        <IconCheck />
                      </span>
                      <div>
                        <strong>{t('create.stateReady')}</strong>
                        <p>
                          {validation.media?.contentType} · {formatBytes(validation.media?.sizeBytes)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <ErrorPanel code={validation.code} message={validation.message}>
                      {validation.state === 'METADATA_ONLY' && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setTab('upload')}
                        >
                          {t('work.uploadAlternative')}
                        </button>
                      )}
                    </ErrorPanel>
                  )}
                  {validation.state === 'METADATA_ONLY' && metadata.title && (
                    <div className="metadata-preview">
                      {metadata.thumbnail && <img src={metadata.thumbnail} alt="" loading="lazy" />}
                      <div>
                        <strong>{metadata.title}</strong>
                        {metadata.author && <p>{metadata.author}</p>}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="source-pane">
              <div
                className={`dropzone ${dragging ? 'is-dragging' : ''} ${file ? 'has-file' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  pickFile(e.dataTransfer.files?.[0])
                }}
              >
                <IconUpload width={26} height={26} />
                {file ? (
                  <>
                    <strong className="dropzone-file">{file.name}</strong>
                    <span className="dropzone-meta">{formatBytes(file.size)}</span>
                  </>
                ) : (
                  <>
                    <strong>{t('create.dropTitle')}</strong>
                    <span className="dropzone-meta">{t('create.dropHint')}</span>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => fileRef.current?.click()}
                >
                  {file ? t('create.changeFile') : t('create.chooseFile')}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="video/*,.mkv,.m4v"
                  hidden
                  onChange={(e) => pickFile(e.target.files?.[0])}
                />
              </div>
              <p className="field-hint">{t('create.uploadLimit')}</p>
              <div className="availability">
                <p className="availability-label">{t('create.availability')}</p>
                <p className="availability-neutral">{t('create.stateUpload')}</p>
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="projectTitle">{t('create.titleLabel')}</label>
            <input
              id="projectTitle"
              type="text"
              maxLength={160}
              placeholder={t('create.titlePlaceholder')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>{t('create.preferences')}</h2>
          </div>
          <PreferencesForm value={settings} onChange={setSettings} disabled={submitting} />
        </section>
      </div>

      {submitError && <p className="form-error">{submitError}</p>}

      <div className="create-footer">
        <span className="create-footer-hint">
          {canStart ? t('create.subtitle') : t('create.needValidSource')}
        </span>
        <button type="button" className="btn btn-primary btn-lg" onClick={start} disabled={!canStart || submitting}>
          {submitting ? t('create.starting') : t('create.start')}
        </button>
      </div>
    </div>
  )
}
