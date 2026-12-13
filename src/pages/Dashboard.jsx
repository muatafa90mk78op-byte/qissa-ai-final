import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useApp } from '../context/AppContext.jsx'
import ProjectCard from '../components/ProjectCard.jsx'
import { IconArrow, IconLink, IconPlus, IconUpload } from '../components/Icons.jsx'

export default function Dashboard() {
  const { t, user } = useApp()
  const navigate = useNavigate()
  const [projects, setProjects] = useState([])
  const [link, setLink] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .listProjects()
      .then(({ projects: rows }) => setProjects(rows))
      .catch(() => setProjects([]))
      .finally(() => setLoading(false))
  }, [])

  const ready = projects.filter((p) => p.state === 'READY_FOR_PROCESSING').length
  const attention = projects.filter((p) => p.state === 'IMPORT_FAILED' || p.state === 'METADATA_ONLY').length

  const submitLink = (event) => {
    event.preventDefault()
    const value = link.trim()
    navigate(value ? `/create?url=${encodeURIComponent(value)}` : '/create')
  }

  return (
    <div className="page-stack">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">{t('dash.greeting')}</p>
          <h1 className="hero-title">{t('dash.heroTitle')}</h1>
          <p className="hero-body">{t('dash.heroBody')}</p>
        </div>

        <form className="hero-source" onSubmit={submitLink}>
          <div className="source-input">
            <IconLink />
            <input
              type="text"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder={t('dash.linkPlaceholder')}
              aria-label={t('dash.linkPlaceholder')}
            />
            <button type="submit" className="btn btn-primary">
              {t('dash.checkSource')}
            </button>
          </div>
          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => navigate('/create?tab=upload')}
            >
              <IconUpload width={18} height={18} />
              {t('dash.upload')}
            </button>
            <span className="hero-hint">{t('dash.uploadHint')}</span>
          </div>
        </form>
      </section>

      <section className="stat-row">
        <article className="stat-card">
          <span className="stat-value">{projects.length}</span>
          <span className="stat-label">{t('dash.statTotal')}</span>
        </article>
        <article className="stat-card stat-success">
          <span className="stat-value">{ready}</span>
          <span className="stat-label">{t('dash.statReady')}</span>
        </article>
        <article className="stat-card stat-warning">
          <span className="stat-value">{attention}</span>
          <span className="stat-label">{t('dash.statAttention')}</span>
        </article>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>{t('dash.recent')}</h2>
          {projects.length > 0 && (
            <Link to="/projects" className="link-inline">
              {t('dash.viewAll')}
              <IconArrow width={16} height={16} />
            </Link>
          )}
        </div>

        {loading ? (
          <div className="skeleton-grid">
            <span className="skeleton-card" />
            <span className="skeleton-card" />
            <span className="skeleton-card" />
          </div>
        ) : projects.length === 0 ? (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">
              <IconPlus />
            </span>
            <h3>{t('dash.emptyTitle')}</h3>
            <p>{t('dash.emptyBody')}</p>
            <Link to="/create" className="btn btn-primary">
              {t('dash.newProject')}
            </Link>
          </div>
        ) : (
          <div className="project-grid">
            {projects.slice(0, 6).map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </section>

      <section className="section flow">
        <h2>{t('dash.flowTitle')}</h2>
        <ol className="flow-steps">
          {[1, 2, 3].map((step) => (
            <li key={step} className="flow-step">
              <span className="flow-index">{step}</span>
              <div>
                <h3>{t(`dash.step${step}Title`)}</h3>
                <p>{t(`dash.step${step}Body`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
