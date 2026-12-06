import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, RefreshCw, Sparkles } from 'lucide-react';
import Brand, { Footer } from '../components/Brand';
import ClipCard from '../components/ClipCard';
import ClipEditDialog from '../components/ClipEditDialog';
import StatusChip from '../components/StatusChip';
import { api, formatTime, mediaUrl } from '../api';
import { useAuth } from '../auth';

export default function ProjectPage() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const [project, setProject] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const videoRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setProject(await api.project(id));
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const working =
    project &&
    (project.status === 'processing' ||
      project.status === 'queued' ||
      project.clips.some((c) => c.status === 'rendering'));

  useEffect(() => {
    if (!working) return;
    const timer = setInterval(load, 2500);
    return () => clearInterval(timer);
  }, [working, load]);

  if (loading) return <div className="boot">Loading project…</div>;
  if (!user) return <Navigate to="/signin" replace />;
  if (!project) {
    return (
      <div className="boot">
        {error || 'Loading project…'}
        {error && (
          <Link to="/" className="btn btn-ghost btn-sm">
            Back to projects
          </Link>
        )}
      </div>
    );
  }

  const seek = (seconds) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = seconds;
    videoRef.current.play().catch(() => {});
  };

  const saveClip = async (patch) => {
    setSaving(true);
    try {
      const updated = await api.updateClip(editing.id, patch);
      setProject((current) => ({
        ...current,
        clips: current.clips.map((c) => (c.id === updated.id ? updated : c)),
      }));
      setEditing(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const readyClips = project.clips.filter((c) => c.has_file);

  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />
        <Link to="/" className="btn btn-ghost btn-sm">
          <ArrowLeft size={15} /> All projects
        </Link>
      </header>

      <main className="page project-page">
        <div className="project-head">
          <div>
            <div className="head-row">
              <h1>{project.title}</h1>
              <StatusChip status={project.status} progress={project.progress} stage={project.stage} />
            </div>
            <p className="muted small">
              {project.source_name} · {formatTime(project.duration)} ·{' '}
              {project.settings.clip_count} clips requested · {project.settings.quality}
            </p>
          </div>
          <div className="head-actions">
            {project.status === 'failed' && (
              <button
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  await api.retry(project.id);
                  load();
                }}
              >
                <RefreshCw size={15} /> Retry
              </button>
            )}
            <a
              className={`btn btn-primary btn-sm ${readyClips.length ? '' : 'is-disabled'}`}
              href={readyClips.length ? mediaUrl(`/api/projects/${project.id}/export`) : undefined}
              aria-disabled={!readyClips.length}
              onClick={(e) => !readyClips.length && e.preventDefault()}
            >
              <Download size={15} /> Export all
            </a>
          </div>
        </div>

        {project.status === 'failed' && <p className="form-error">{project.error}</p>}
        {project.status === 'ready' && project.ai_mode === 'heuristic' && (
          <p className="notice">
            <Sparkles size={15} /> {project.error || 'These clips are an even split, not AI picks.'}
          </p>
        )}
        {working && (
          <div className="processing-banner">
            <div>
              <strong>{project.stage}</strong>
              <span className="muted small">Clips appear as soon as they render.</span>
            </div>
            <div className="progress-track wide">
              <div className="progress-fill" style={{ width: `${project.progress}%` }} />
            </div>
          </div>
        )}

        <div className="project-layout">
          <section className="source-column">
            <div className="panel">
              <h2 className="panel-title">Source</h2>
              <video
                ref={videoRef}
                className="source-video"
                src={mediaUrl(`/api/projects/${project.id}/video`)}
                controls
                playsInline
                preload="metadata"
              />
            </div>

            <div className="panel transcript-panel">
              <h2 className="panel-title">
                Transcript <span className="muted small">{project.transcript.length} lines</span>
              </h2>
              {project.transcript.length === 0 ? (
                <p className="muted small">
                  No transcript yet. It is created during processing when an OpenAI key is
                  configured.
                </p>
              ) : (
                <ol className="transcript">
                  {project.transcript.map((line, index) => (
                    <li key={`${line.start}-${index}`}>
                      <button type="button" onClick={() => seek(line.start)}>
                        <span className="stamp">{formatTime(line.start)}</span>
                        {line.text}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>

          <section className="clips-column">
            <div className="section-head">
              <h2>Clips</h2>
              <span className="muted small">{readyClips.length} ready</span>
            </div>
            {project.clips.length === 0 ? (
              <div className="empty-state">
                <h3>No clips yet</h3>
                <p>{working ? 'Finding the strongest moments…' : 'Nothing was generated.'}</p>
              </div>
            ) : (
              <div className="clip-list">
                {project.clips.map((clip) => (
                  <ClipCard key={clip.id} clip={clip} onEdit={setEditing} />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
      <Footer />

      {editing && (
        <ClipEditDialog
          clip={editing}
          saving={saving}
          onClose={() => setEditing(null)}
          onSave={saveClip}
        />
      )}
    </div>
  );
}
