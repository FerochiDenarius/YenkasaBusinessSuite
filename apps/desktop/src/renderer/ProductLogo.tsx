import logoUrl from '../assets/branding/yenkasa-africa-emblem.png';
import './product-logo.css';

export function ProductLogo({
  className = '',
  alt = 'YKB Africa Emblem',
}: {
  className?: string;
  alt?: string;
}) {
  return (
    <img
      className={`product-logo ${className}`.trim()}
      src={logoUrl}
      alt={alt}
      draggable={false}
    />
  );
}
