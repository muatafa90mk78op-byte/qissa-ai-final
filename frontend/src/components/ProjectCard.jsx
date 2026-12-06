import { Link } from 'react-router-dom';
import { Clock3, Scissors, Trash2 } from 'lucide-react';
import StatusChip from './StatusChip';
import { formatTime } from '../api';

export default function ProjectCard({ project, onDelete }) {
  const ready = project.clips.filter((c) => c.has_file).length;
  return (
    <article className="project-card">
      <div className="project-thumb">
        {project.clips[0]?.has_file ? (
          <img src={`/api/clips/${project.clips[0].id}/thumbnail?token=${localStorage.getItem('clipora_token')}`} alt="" loading="lazy" />
        ) : (
          <span className="thumb-placeholder">
            <Scissors size={22} />
          </span>
        )}
        <StatusChip status={project.status} progress={project.progress} stage={project.stage} />
      </div>
      <div className="project-body">
        <Link to={`/p/${project.id}`} className="project-title">
          {project.title}
        </Link>
        <div className="project-meta">
          <span>
            <Clock3 size={14} /> {formatTime(project.duration)}
          </span>
          <span>
            <Scissors size={14} /> {ready}/{project.clips.length || project.settings.clip_count} clips
          </span>
        </div>
        {project.status === 'processing' && (
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${project.progress}%` }} />
          </div>
        )}
        {project.status === 'failed' && <p className="card-error">{project.error}</p>}
        {project.error && project.status === 'ready' && <p className="card-note">{project.error}</p>}
      </div>
      <button
        className="icon-btn project-delete"
        aria-label={`Delete ${project.title}`}
        onClick={() => onDelete(project)}
      >
        <Trash2 size={15} />
      </button>
    </article>
  );
}
