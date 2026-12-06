import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import Brand, { Footer } from '../components/Brand';
import { useAuth } from '../auth';

export default function AuthPage() {
  const { user, signIn } = useAuth();
  const [mode, setMode] = useState('register');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signIn(mode, form);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <section className="auth-aside">
        <Brand />
        <div className="auth-copy">
          <p className="eyebrow">
            <Sparkles size={14} /> AI clipping studio
          </p>
          <h1>
            One long video.
            <br />
            <span className="grad-text">A feed full of clips.</span>
          </h1>
          <p className="lead">
            Upload a podcast, interview or talk. CLIPORA transcribes it, finds the moments worth
            stopping for, and renders vertical clips with captions.
          </p>
          <ul className="auth-points">
            {[
              'Sentence-aligned cuts — no mid-word edits',
              'Scored hooks, ranked by real context',
              '9:16 MP4 exports, ready to post',
            ].map((point) => (
              <li key={point}>
                <Check size={15} /> {point}
              </li>
            ))}
          </ul>
        </div>
        <Footer />
      </section>

      <section className="auth-main">
        <form className="auth-card" onSubmit={submit}>
          <h2>{mode === 'register' ? 'Create your studio' : 'Welcome back'}</h2>
          <p className="muted">
            {mode === 'register'
              ? 'Free to start. Your projects stay in your account.'
              : 'Sign in to pick up where you left off.'}
          </p>

          {mode === 'register' && (
            <label className="field">
              <span>Name</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Your name"
                autoComplete="name"
              />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@studio.com"
              autoComplete="email"
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="At least 8 characters"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            />
          </label>

          {error && <p className="form-error">{error}</p>}

          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'}
            {!busy && <ArrowRight size={16} />}
          </button>

          <p className="switch-line">
            {mode === 'register' ? 'Already have an account?' : 'New to CLIPORA?'}{' '}
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setMode(mode === 'register' ? 'login' : 'register');
                setError('');
              }}
            >
              {mode === 'register' ? 'Sign in' : 'Create one'}
            </button>
          </p>
        </form>
      </section>
    </div>
  );
}
