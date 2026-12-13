import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useApp } from '../context/AppContext.jsx'
import StateBadge from '../components/StateBadge.jsx'
import ErrorPanel from '../components/ErrorPanel.jsx'
import { IconBack, IconFilm, IconPlay, IconShield, IconTrash } from '../components/Icons.jsx'
import { formatBytes, formatDate, formatDuration } from '../lib/format.js'

const STYLE_LABEL = { bold: 'styleBold', clean: 'styleClean', minimal: 'styleMinimal' }

export default function ProjectWorkspace() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t, locale, errorText } = useApp()
  const [project, setProject] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api
      .getProject(id)
      .then((data) => {
        if (!cancelled) setProject(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err.status === 404 ? t('work.notFound') : errorText(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, errorText, t])

  const remove = async () => {
    if (!window.confirm(t('projects.deleteConfirm'))) return
    try {
      await api.deleteProject(id)
      navigate('/projects')
    } catch (err) {
      setError(errorText(err))
    }
  }

  if (loading) {
    return (
      <div className="page-stack">
        <span className="skeleton-block" />
        <span className="skeleton-block tall" />
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="page-stack">
        <Link to="/projects" className="link-inline">
          <IconBack width={16} height={16} />
          {t('work.back')}
        </Link>
        <div className="empty-state">
          <h3>{error || t('work.notFound')}</h3>
        </div>
      </div>
    )
  }

  const broken = project.state === 'METADATA_ONLY' || project.state === 'IMPORT_FAILED'
  const prefs = project.settings || {}

  return (
    <div className="page-stack">
      <div className="work-head">
        <Link to="/projects" className="link-inline">
          <IconBack width={16} height={16} />
          {t('work.back')}
        </Link>
        <div className="work-title-row">
          <h1 className="work-title">{project.title}</h1>
          <StateBadge state={project.state} />
        </div>
        <div className="work-meta">
          <span>{t('work.created')}: {formatDate(project.createdAt, locale)}</span>
          <span>{t('work.duration')}: {formatDuration(project.durationSec, locale)}</span>
          {project.sourceProvider && <span>{t('work.provider')}: {project.sourceProvider}</span>}
          <button type="button" className="text-button danger" onClick={remove}>
            <IconTrash width={16} height={16} />
            {t('work.delete')}
          </button>
        </div>
      </div>

      <div className="work-grid">
        <div className="work-main">
          <section className="panel">
            <div className="panel-head">
              <h2>{t('work.source')}</h2>
            </div>
            {project.mediaUrl ? (
              <div className="player">
                <video
                  key={project.mediaUrl}
                  controls
                  preload="metadata"
                  poster={project.thumbnailUrl || undefined}
                  src={project.mediaUrl}
                >
                  <track kind="captions" />
                </video>
              </div>
            ) : (
              <div className="player-placeholder">
                {project.metadata?.thumbnail ? (
                  <img src={project.metadata.thumbnail} alt={t('work.thumbnailAlt')} />
                ) : (
                  <span className="player-placeholder-icon" aria-hidden="true">
                    <IconFilm width={34} height={34} />
                  </span>
                )}
                <p>{project.errorCode ? t(`err.${project.errorCode}`) : t('work.notVerified')}</p>
              </div>
            )}
            {project.sourceUrl && (
              <p className="source-link" dir="ltr">
                {project.sourceUrl}
              </p>
            )}
          </section>

          {broken && (
            <ErrorPanel code={project.errorCode} message={project.errorMessage}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/create?tab=upload')}
              >
                {t('work.uploadAlternative')}
              </button>
              {project.sourceUrl && project.state === 'IMPORT_FAILED' && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => navigate(`/create?url=${encodeURIComponent(project.sourceUrl)}`)}
                >
                  {t('common.retry')}
                </button>
              )}
            </ErrorPanel>
          )}

          <section className="panel">
            <div className="panel-head">
              <h2>{t('work.transcript')}</h2>
            </div>
            <p className="muted-note">{t('work.noTranscript')}</p>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>{t('work.clipPreview')}</h2>
            </div>
            <p className="muted-note">{t('work.clipsEmpty')}</p>
          </section>
        </div>

        <aside className="work-side">
          <section className="panel">
            <div className="panel-head">
              <h2>{t('work.info')}</h2>
            </div>
            <dl className="detail-list">
              <div>
                <dt>{t('work.titleLabel')}</dt>
                <dd>{project.title}</dd>
              </div>
              {project.sourceName && (
                <div>
                  <dt>{project.sourceType === 'upload' ? t('work.file') : t('work.link')}</dt>
                  <dd className="break-all">{project.sourceName}</dd>
                </div>
              )}
              <div>
                <dt>{t('work.duration')}</dt>
                <dd>{formatDuration(project.durationSec, locale)}</dd>
              </div>
              {project.asset?.sizeBytes && (
                <div>
                  <dt>{t('work.size')}</dt>
                  <dd>{formatBytes(project.asset.sizeBytes)}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>{t('work.verification')}</h2>
              <span className={`verify-pill ${project.asset?.verified ? 'ok' : 'no'}`}>
                <IconShield width={14} height={14} />
                {project.asset?.verified ? t('work.verified') : t('work.notVerified')}
              </span>
            </div>
            {project.asset ? (
              <dl className="detail-list">
                <div>
                  <dt>{t('work.streams')}</dt>
                  <dd>
                    {project.asset.streams?.video && (
                      <span>
                        {t('work.video')}: {project.asset.streams.video.codec}{' '}
                        {project.asset.streams.video.width}×{project.asset.streams.video.height}
                      </span>
                    )}
                    <br />
                    {project.asset.streams?.audio ? (
                      <span>
                        {t('work.audio')}: {project.asset.streams.audio.codec}
                      </span>
                    ) : (
                      <span>{t('work.noAudio')}</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t('work.checksum')}</dt>
                  <dd className="mono break-all">{project.asset.sha256?.slice(0, 24)}…</dd>
                </div>
              </dl>
            ) : (
              <p className="muted-note">{t('work.notVerified')}</p>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>{t('work.timeline')}</h2>
            </div>
            <ol className="timeline">
              {(project.job?.events || []).map((event, index) => (
                <li key={`${event.state}-${index}`} className="timeline-item">
                  <span className="timeline-dot" aria-hidden="true" />
                  <div>
                    <p className="timeline-state">{t(`state.${event.state}`)}</p>
                    <p className="timeline-desc">{t(`stateDesc.${event.state}`)}</p>
                    <time className="timeline-time">
                      {new Date(event.createdAt).toLocaleTimeString(locale === 'ar' ? 'ar' : 'en-GB', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>{t('work.preferences')}</h2>
            </div>
            <dl className="detail-list">
              <div>
                <dt>{t('create.clipCount')}</dt>
                <dd>{prefs.clipCount}</dd>
              </div>
              <div>
                <dt>{t('create.targetDuration')}</dt>
                <dd>
                  {prefs.targetDuration} {t('create.seconds')}
                </dd>
              </div>
              <div>
                <dt>{t('create.aspect')}</dt>
                <dd>{prefs.aspectRatio}</dd>
              </div>
              <div>
                <dt>{t('create.language')}</dt>
                <dd>{prefs.language === 'auto' ? t('create.autoDetect') : prefs.language === 'ar' ? t('common.arabic') : t('common.english')}</dd>
              </div>
              <div>
                <dt>{t('create.captionStyle')}</dt>
                <dd>{t(`create.${STYLE_LABEL[prefs.captionStyle] || 'styleBold'}`)}</dd>
              </div>
              {prefs.topic && (
                <div>
                  <dt>{t('create.topic')}</dt>
                  <dd>{prefs.topic}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="panel panel-note">
            <div className="panel-head">
              <h2>
                <IconPlay width={16} height={16} /> {t('work.pipelineTitle')}
              </h2>
            </div>
            <p className="muted-note">{t('work.pipelineBody')}</p>
          </section>
        </aside>
      </div>
    </div>
  )
}
