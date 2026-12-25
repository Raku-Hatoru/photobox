import { Link } from 'react-router-dom';
import { Logo } from './Logo';

interface PublicHeaderProps {
  variant: 'steps';
  activeStep: 1 | 2 | 3;
}

interface ShareHeaderProps {
  variant: 'share';
  daysLeft?: number | null;
}

interface AdminHeaderProps {
  variant: 'admin';
  basePath: string;
  activeTab: 'sesi' | 'template';
  onLogout: () => void;
}

type HeaderProps = PublicHeaderProps | ShareHeaderProps | AdminHeaderProps;

export function Header(props: HeaderProps) {
  const logoTo = props.variant === 'admin' ? `${props.basePath}/sesi` : '/';

  return (
    <header className="w-full border-b-2 border-bauhaus-ink bg-bauhaus-bg">
      <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
        <Link to={logoTo} className="focus-visible:outline-bauhaus-blue">
          <Logo />
        </Link>

        {props.variant === 'steps' && (
          <nav aria-label="Tahapan photobox" className="flex items-center gap-1 sm:gap-2">
            {[
              { step: 1 as const, label: '1. Template' },
              { step: 2 as const, label: '2. Foto' },
              { step: 3 as const, label: '3. Unduh' },
            ].map((item) => {
              const isActive = props.activeStep === item.step;
              return (
                <span
                  key={item.step}
                  aria-current={isActive ? 'step' : undefined}
                  className={`px-3 py-1.5 text-sm font-bold sm:px-4 sm:text-base ${
                    isActive
                      ? 'bg-bauhaus-ink text-bauhaus-white'
                      : 'text-bauhaus-ink'
                  }`}
                >
                  {item.label}
                </span>
              );
            })}
          </nav>
        )}

        {props.variant === 'share' && typeof props.daysLeft === 'number' && props.daysLeft > 0 && (
          <span className="bg-bauhaus-yellow px-4 py-2 text-sm font-bold text-bauhaus-ink sm:text-base">
            Aktif {props.daysLeft} hari lagi
          </span>
        )}

        {props.variant === 'admin' && (
          <nav aria-label="Navigasi admin" className="flex items-center gap-2">
            <Link
              to={`${props.basePath}/sesi`}
              className={`bauhaus-btn px-4 py-1.5 text-sm sm:px-5 sm:py-2 sm:text-base ${
                props.activeTab === 'sesi'
                  ? 'bg-bauhaus-ink text-bauhaus-white'
                  : 'bg-bauhaus-white text-bauhaus-ink hover:bg-bauhaus-surface'
              }`}
            >
              Sesi
            </Link>
            <Link
              to={`${props.basePath}/template`}
              className={`bauhaus-btn px-4 py-1.5 text-sm sm:px-5 sm:py-2 sm:text-base ${
                props.activeTab === 'template'
                  ? 'bg-bauhaus-ink text-bauhaus-white'
                  : 'bg-bauhaus-white text-bauhaus-ink hover:bg-bauhaus-surface'
              }`}
            >
              Template
            </Link>
            <button
              type="button"
              onClick={props.onLogout}
              className="bauhaus-btn bg-bauhaus-white px-4 py-1.5 text-sm text-bauhaus-ink hover:bg-bauhaus-red hover:text-bauhaus-white sm:px-5 sm:py-2 sm:text-base"
            >
              Keluar
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}
