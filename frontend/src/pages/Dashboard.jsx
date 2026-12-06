import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogOut, Sparkles } from 'lucide-react';
import Brand, { Footer } from '../components/Brand';
import ProjectCard from '../components/ProjectCard';
import UploadPanel from '../components/UploadPanel';
import { api, uploadProject } from '../api';
import { useAuth } from '../auth';

export default function Dashboard() {
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api
      .projects()
      .then(setProjects)
      .catch((err) => setError(err.message))
      .finally(() => setFetching(false));
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const active = projects.some((p) => p.status === 'processing' || p.status === 'queued');
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [active, load]);

  if (loading) return <div className="boot">Loading studio…</div>;
  if (!user) return <Navigate to="/signin" replace />;

  const start = async (file, settings) => {
    setError('');
    setUploading(true);
    setProgress(0);
    const form = new FormData();
    form.append('file', file);
    form.append('title', settings.title);
    form.append('clip_count', settings.clip_count);
    form.append('min_duration', settings.min_duration);
    form.append('max_duration', settings.max_duration);
    form.append('quality', settings.quality);
    try {
      const project = await uploadProject(form, setProgress);
      navigate(`/p/${project.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const remove = async (project) => {
    if (!window.confirm(`Delete “${project.title}” and its clips?`)) return;
    await api.deleteProject(project.id);
    setProjects((list) => list.filter((p) => p.id !== project.id));
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />
        <div className="topbar-right">
          <span className="avatar">{(user.name || user.email)[0].toUpperCase()}</span>
          <span className="user-name">{user.name || user.email}</span>
          <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="page">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <Sparkles size={14} /> AI clipping studio
            </p>
            <h1>
              Turn long videos into
              <span className="grad-text"> clips people finish.</span>
            </h1>
            <p className="lead">
              Upload an episode, choose how many clips you want, and CLIPORA finds the strongest
              standalone moments — then renders vertical MP4s with captions.
            </p>
            <dl className="stats">
              <div>
                <dt>{projects.length}</dt>
                <dd>Projects</dd>
              </div>
              <div>
                <dt>{projects.reduce((n, p) => n + p.clips.filter((c) => c.has_file).length, 0)}</dt>
                <dd>Clips rendered</dd>
              </div>
              <div>
                <dt>9:16</dt>
                <dd>Default format</dd>
              </div>
            </dl>
          </div>
          <div className="hero-panel">
            <UploadPanel onSubmit={start} busy={uploading} progress={progress} />
          </div>
        </section>

        {error && <p className="form-error">{error}</p>}

        <section className="projects">
          <div className="section-head">
            <h2>Your projects</h2>
            {active && <span className="muted small">Processing — this page refreshes itself.</span>}
          </div>
          {fetching ? (
            <p className="muted">Loading projects…</p>
          ) : projects.length === 0 ? (
            <div className="empty-state">
              <h3>No projects yet</h3>
              <p>Upload your first long video to see clips appear here.</p>
            </div>
          ) : (
            <div className="project-grid">
              {projects.map((project) => (
                <ProjectCard key={project.id} project={project} onDelete={remove} />
              ))}
            </div>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
