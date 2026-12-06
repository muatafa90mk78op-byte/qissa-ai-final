const LABELS = {
  queued: 'Queued',
  processing: 'Processing',
  ready: 'Ready',
  failed: 'Failed',
  rendering: 'Rendering',
};

export default function StatusChip({ status, progress = 0, stage = '' }) {
  const label = LABELS[status] || status;
  return (
    <span className={`chip chip-${status}`} title={stage || label}>
      <i className="dot" />
      {status === 'processing' ? `${label} ${progress}%` : label}
    </span>
  );
}
