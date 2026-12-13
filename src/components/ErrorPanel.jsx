import { useApp } from '../context/AppContext.jsx'
import { IconAlert } from './Icons.jsx'

export default function ErrorPanel({ code, message, children }) {
  const { t } = useApp()
  const localized = code ? t(`err.${code}`) : null
  const text = localized && localized !== `err.${code}` ? localized : message || t('err.INTERNAL_ERROR')

  return (
    <div className="error-panel" role="alert">
      <div className="error-panel-head">
        <IconAlert />
        <h3>{t('work.errorTitle')}</h3>
      </div>
      <p className="error-panel-text">{text}</p>
      {code && (
        <p className="error-panel-code">
          <span>{t('work.code')}</span>
          <code>{code}</code>
        </p>
      )}
      {children && <div className="error-panel-actions">{children}</div>}
    </div>
  )
}
