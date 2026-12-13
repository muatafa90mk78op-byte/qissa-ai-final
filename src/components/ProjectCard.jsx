import { Link } from 'react-router-dom'
import { useApp } from '../context/AppContext.jsx'
import { formatDate, formatDuration } from '../lib/format.js'
import { IconFilm } from './Icons.jsx'
import StateBadge from './StateBadge.jsx'

export default function ProjectCard({ project }) {
  const { t, locale } = useApp()

  return (
    <Link to={`/projects/${project.id}`} className="project-card">
      <div className="project-thumb">
        {project.thumbnailUrl ? (
          <img src={project.thumbnailUrl} alt="" loading="lazy" />
        ) : (
          <span className="project-thumb-empty" aria-hidden="true">
            <IconFilm width={26} height={26} />
          </span>
        )}
        <span className="project-thumb-duration">{formatDuration(project.durationSec, locale)}</span>
      </div>
      <div className="project-body">
        <h3 className="project-title" title={project.title}>
          {project.title}
        </h3>
        <div className="project-meta">
          <StateBadge state={project.state} />
          <span className="project-date">{formatDate(project.createdAt, locale)}</span>
        </div>
      </div>
    </Link>
  )
}
