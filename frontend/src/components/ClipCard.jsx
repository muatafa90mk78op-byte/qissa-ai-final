import { useState } from 'react';
import { Download, Pencil, Play } from 'lucide-react';
import { formatTime, mediaUrl } from '../api';

export default function ClipCard({ clip, onEdit }) {
  const [playing, setPlaying] = useState(false);
  const ready = clip.status === 'ready' && clip.has_file;

  return (
    <article className="clip-card">
      <div className="clip-visual">
        {playing && ready ? (
          <video src={mediaUrl(`/api/clips/${clip.id}/media`)} controls autoPlay playsInline />
        ) : (
          <button
            type="button"
            className="clip-poster"
            onClick={() => ready && setPlaying(true)}
            disabled={!ready}
            aria-label={`Play ${clip.title}`}
          >
            {clip.has_file ? (
              <img src={mediaUrl(`/api/clips/${clip.id}/thumbnail`)} alt="" loading="lazy" />
            ) : (
              <span className="thumb-placeholder" />
            )}
            {ready && (
              <span className="play-badge">
                <Play size={16} fill="currentColor" />
              </span>
            )}
            {clip.status === 'rendering' && <span className="clip-rendering">Rendering…</span>}
          </button>
        )}
        {clip.score > 0 && <span className="score-badge">{clip.score}</span>}
      </div>

      <div className="clip-body">
        <div className="clip-top">
          <h4>{clip.title}</h4>
          <span className="clip-time">
            {formatTime(clip.start)} – {formatTime(clip.end)}
          </span>
        </div>
        {clip.hook && <p className="clip-hook">“{clip.hook}”</p>}
        {clip.reason && <p className="clip-reason">{clip.reason}</p>}
        {clip.error && <p className="card-error">{clip.error}</p>}
        {clip.tags.length > 0 && (
          <div className="tag-row">
            {clip.tags.map((tag) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
          </div>
        )}
        <div className="clip-actions">
          <a
            className={`btn btn-ghost btn-sm ${ready ? '' : 'is-disabled'}`}
            href={ready ? mediaUrl(`/api/clips/${clip.id}/download`) : undefined}
            aria-disabled={!ready}
            onClick={(e) => !ready && e.preventDefault()}
          >
            <Download size={15} /> MP4
          </a>
          <button className="btn btn-ghost btn-sm" onClick={() => onEdit(clip)}>
            <Pencil size={15} /> Trim
          </button>
        </div>
      </div>
    </article>
  );
}
