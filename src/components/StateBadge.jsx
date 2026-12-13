import { useApp } from '../context/AppContext.jsx'

const TONES = {
  READY_FOR_PROCESSING: 'success',
  METADATA_ONLY: 'warning',
  IMPORT_FAILED: 'danger',
  CREATED: 'neutral',
}

export default function StateBadge({ state }) {
  const { t } = useApp()
  const tone = TONES[state] || 'processing'
  return (
    <span className={`badge badge-${tone}`}>
      <span className="badge-dot" aria-hidden="true" />
      {t(`state.${state}`)}
    </span>
  )
}
