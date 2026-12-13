import { useApp } from '../context/AppContext.jsx'

const ASPECTS = ['9:16', '16:9', '1:1', '4:5']
const DURATIONS = [15, 30, 45, 60, 90]
const STYLES = ['bold', 'clean', 'minimal']

export default function PreferencesForm({ value, onChange, disabled = false }) {
  const { t } = useApp()

  const update = (patch) => onChange({ ...value, ...patch })

  return (
    <div className="pref-form">
      <div className="field">
        <div className="field-head">
          <label htmlFor="clipCount">{t('create.clipCount')}</label>
          <span className="field-value">{value.clipCount}</span>
        </div>
        <div className="stepper">
          <button
            type="button"
            className="stepper-btn"
            onClick={() => update({ clipCount: Math.max(1, value.clipCount - 1) })}
            disabled={disabled || value.clipCount <= 1}
            aria-label="−"
          >
            −
          </button>
          <input
            id="clipCount"
            type="range"
            min="1"
            max="10"
            step="1"
            value={value.clipCount}
            onChange={(e) => update({ clipCount: Number(e.target.value) })}
            disabled={disabled}
          />
          <button
            type="button"
            className="stepper-btn"
            onClick={() => update({ clipCount: Math.min(10, value.clipCount + 1) })}
            disabled={disabled || value.clipCount >= 10}
            aria-label="+"
          >
            +
          </button>
        </div>
        <p className="field-hint">{t('create.clipCountHint')}</p>
      </div>

      <div className="field">
        <span className="field-label">{t('create.targetDuration')}</span>
        <div className="chip-row">
          {DURATIONS.map((seconds) => (
            <button
              key={seconds}
              type="button"
              className={`chip ${value.targetDuration === seconds ? 'is-active' : ''}`}
              onClick={() => update({ targetDuration: seconds })}
              disabled={disabled}
            >
              {seconds}
              <span className="chip-suffix">{t('create.seconds')}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field-grid">
        <div className="field">
          <label htmlFor="lang">{t('create.language')}</label>
          <select
            id="lang"
            value={value.language}
            onChange={(e) => update({ language: e.target.value })}
            disabled={disabled}
          >
            <option value="auto">{t('create.autoDetect')}</option>
            <option value="en">{t('common.english')}</option>
            <option value="ar">{t('common.arabic')}</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="caption">{t('create.captionStyle')}</label>
          <select
            id="caption"
            value={value.captionStyle}
            onChange={(e) => update({ captionStyle: e.target.value })}
            disabled={disabled}
          >
            {STYLES.map((style) => (
              <option key={style} value={style}>
                {t(`create.style${style[0].toUpperCase()}${style.slice(1)}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <span className="field-label">{t('create.aspect')}</span>
        <div className="aspect-grid">
          {ASPECTS.map((aspect) => (
            <button
              key={aspect}
              type="button"
              className={`aspect-card ${value.aspectRatio === aspect ? 'is-active' : ''}`}
              onClick={() => update({ aspectRatio: aspect })}
              disabled={disabled}
            >
              <span
                className="aspect-shape"
                style={{ aspectRatio: aspect.replace(':', '/') }}
                aria-hidden="true"
              />
              <span>{aspect}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="topic">
          {t('create.topic')} <span className="field-optional">({t('common.optional')})</span>
        </label>
        <textarea
          id="topic"
          rows="3"
          maxLength={500}
          placeholder={t('create.topicPlaceholder')}
          value={value.topic}
          onChange={(e) => update({ topic: e.target.value })}
          disabled={disabled}
        />
      </div>
    </div>
  )
}
