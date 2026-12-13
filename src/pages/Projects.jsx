import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useApp } from '../context/AppContext.jsx'
import ProjectCard from '../components/ProjectCard.jsx'
import { IconPlus, IconSearch, IconTrash } from '../components/Icons.jsx'

export default function Projects() {
  const { t, errorText } = useApp()
  const [projects, setProjects] = useState([])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('newest')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      setLoading(true)
      api
        .listProjects(query, sort)
        .then(({ projects: rows }) => {
          if (!cancelled) setProjects(rows)
        })
        .catch((err) => {
          if (!cancelled) setError(errorText(err))
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, sort, errorText])

  const remove = async (project) => {
    if (!window.confirm(t('projects.deleteConfirm'))) return
    try {
      await api.deleteProject(project.id)
      setProjects((rows) => rows.filter((row) => row.id !== project.id))
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <div className="page-stack">
      <header className="page-head">
        <div>
          <h1>{t('projects.title')}</h1>
          <p className="page-sub">{t('projects.subtitle')}</p>
        </div>
        <Link to="/create" className="btn btn-primary">
          <IconPlus width={18} height={18} />
          {t('projects.create')}
        </Link>
      </header>

      <div className="toolbar">
        <div className="search-field">
          <IconSearch />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('projects.search')}
            aria-label={t('projects.search')}
          />
        </div>
        <label className="sort-field">
          <span>{t('projects.sort')}</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">{t('projects.sortNewest')}</option>
            <option value="oldest">{t('projects.sortOldest')}</option>
            <option value="title">{t('projects.sortTitle')}</option>
          </select>
        </label>
      </div>

      {error && <p className="form-error">{error}</p>}

      {loading ? (
        <div className="skeleton-grid">
          <span className="skeleton-card" />
          <span className="skeleton-card" />
          <span className="skeleton-card" />
        </div>
      ) : projects.length === 0 ? (
        <div className="empty-state">
          <h3>{query ? t('projects.searchEmpty') : t('projects.emptyTitle')}</h3>
          {!query && <p>{t('projects.emptyBody')}</p>}
          {!query && (
            <Link to="/create" className="btn btn-primary">
              {t('projects.create')}
            </Link>
          )}
        </div>
      ) : (
        <ul className="project-list">
          {projects.map((project) => (
            <li key={project.id} className="project-row">
              <div className="project-row-main">
                <ProjectCard project={project} />
              </div>
              <button
                type="button"
                className="icon-button danger"
                onClick={() => remove(project)}
                aria-label={t('projects.delete')}
                title={t('projects.delete')}
              >
                <IconTrash />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
