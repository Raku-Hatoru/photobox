interface LogoProps {
  className?: string;
  size?: 'md' | 'lg';
}

export function Logo({ className = '', size = 'md' }: LogoProps) {
  const iconHeight = size === 'lg' ? 28 : 22;
  const textClass = size === 'lg' ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={Math.round(iconHeight * 2.95)}
        height={iconHeight}
        viewBox="0 0 65 22"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="10" cy="11" r="9.5" fill="#c8261b" />
        <rect x="23" y="2" width="18" height="18" fill="#17499d" />
        <polygon points="44,20 54,2 64,20" fill="#f4c20d" />
      </svg>
      <span className={`${textClass} font-bold tracking-tight text-bauhaus-ink leading-none`}>
        Photobox
      </span>
    </span>
  );
}
