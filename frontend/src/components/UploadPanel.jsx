import { useRef, useState } from 'react';
import { FileVideo, UploadCloud, X } from 'lucide-react';

const DEFAULTS = {
  clip_count: 4,
  min_duration: 20,
  max_duration: 60,
  quality: '1080p',
};

export default function UploadPanel({ onSubmit, busy, progress }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [settings, setSettings] = useState(DEFAULTS);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');

  const pick = (picked) => {
    if (!picked) return;
    const allowed = ['mp4', 'mov', 'webm', 'mkv', 'm4v'];
    const ext = picked.name.split('.').pop().toLowerCase();
    if (!allowed.includes(ext)) {
      setError('Use an MP4, MOV, WebM, MKV or M4V file.');
      return;
    }
    setError('');
    setFile(picked);
    if (!title) setTitle(picked.name.replace(/\.[^.]+$/, '').slice(0, 120));
  };

  const submit = (event) => {
    event.preventDefault();
    if (!file) {
      setError('Choose a video to upload first.');
      return;
    }
    if (settings.max_duration <= settings.min_duration) {
      setError('Maximum length must be longer than the minimum.');
      return;
    }
    onSubmit(file, { title, ...settings });
  };

  return (
    <form className="upload-panel" onSubmit={submit}>
      <div
        className={`dropzone ${dragging ? 'is-dragging' : ''} ${file ? 'has-file' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files?.[0]);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv,.m4v"
          hidden
          onChange={(e) => pick(e.target.files?.[0])}
        />
        {file ? (
          <div className="file-row">
            <FileVideo size={22} />
            <div className="file-meta">
              <strong>{file.name}</strong>
              <span>{(file.size / 1024 / 1024).toFixed(1)} MB</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Remove file"
              onClick={(e) => {
                e.stopPropagation();
                setFile(null);
              }}
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <div className="drop-empty">
            <UploadCloud size={30} />
            <strong>Drop a podcast, interview or talk</strong>
            <span>MP4 · MOV · WebM · MKV · up to 2 GB</span>
          </div>
        )}
      </div>

      <label className="field">
        <span>Project title</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Episode 12 — building in public"
          maxLength={180}
        />
      </label>

      <div className="settings-grid">
        <label className="field">
          <span>Clips</span>
          <select
            value={settings.clip_count}
            onChange={(e) => setSettings({ ...settings, clip_count: Number(e.target.value) })}
          >
            {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Min length (s)</span>
          <input
            type="number"
            min={5}
            max={120}
            value={settings.min_duration}
            onChange={(e) => setSettings({ ...settings, min_duration: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Max length (s)</span>
          <input
            type="number"
            min={8}
            max={180}
            value={settings.max_duration}
            onChange={(e) => setSettings({ ...settings, max_duration: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Export quality</span>
          <select
            value={settings.quality}
            onChange={(e) => setSettings({ ...settings, quality: e.target.value })}
          >
            <option value="1080p">1080p</option>
            <option value="720p">720p</option>
          </select>
        </label>
      </div>

      {error && <p className="form-error">{error}</p>}

      <button className="btn btn-primary btn-block" disabled={busy}>
        {busy ? `Uploading… ${progress}%` : 'Generate clips'}
      </button>
      {busy && (
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
      )}
      <p className="hint">
        Vertical 9:16 clips, sentence-aligned cuts, captions burned in when a transcript exists.
      </p>
    </form>
  );
}
