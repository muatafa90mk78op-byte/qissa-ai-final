import { Link } from 'react-router-dom';

export function Mark({ size = 34 }) {
  return (
    <span className="mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size * 0.56} height={size * 0.56}>
        <path d="M4 5.5h11.5a1 1 0 0 1 1 1v3.2l3.6-2.3v9.2l-3.6-2.3v3.2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Z" fill="currentColor" />
      </svg>
    </span>
  );
}

export default function Brand({ to = '/', compact = false }) {
  return (
    <Link to={to} className="brand">
      <Mark />
      {!compact && (
        <span className="brand-text">
          <strong>CLIPORA</strong>
          <em>AI</em>
        </span>
      )}
    </Link>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <span>CLIPORA AI — from long-form to scroll-stopping.</span>
      <span>
        Designed &amp; Created by <b>Mustafa Mohammed Fares Abu Maamar</b>
      </span>
    </footer>
  );
}
