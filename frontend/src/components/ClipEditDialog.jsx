import { useEffect, useState } from 'react';

export default function ClipEditDialog({ clip, onClose, onSave, saving }) {
  const [title, setTitle] = useState(clip.title);
  const [start, setStart] = useState(clip.start.toFixed(1));
  const [end, setEnd] = useState(clip.end.toFixed(1));
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = (event) => {
    event.preventDefault();
    const s = Number(start);
    const e = Number(end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e - s < 1) {
      setError('The end time must be at least 1 second after the start.');
      return;
    }
    onSave({ title: title.trim() || clip.title, start: s, end: e });
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-label="Edit clip">
        <h3>Edit clip</h3>
        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={180} />
        </label>
        <div className="settings-grid two">
          <label className="field">
            <span>Start (s)</span>
            <input type="number" step="0.1" min="0" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="field">
            <span>End (s)</span>
            <input type="number" step="0.1" min="1" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>
        {error && <p className="form-error">{error}</p>}
        <p className="hint">Saving re-renders this clip from the source video.</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save & re-render'}
          </button>
        </div>
      </form>
    </div>
  );
}
