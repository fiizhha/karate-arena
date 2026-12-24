import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { buttonClass, EmptyState } from '../components/ui';

export function NotFoundPage() {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-5 py-12">
      <div className="w-full max-w-lg">
        <p className="mb-5 text-center font-display text-[96px] font-semibold leading-none tracking-[0.04em] text-fg/10 sm:text-[128px]">
          404
        </p>
        <EmptyState
          icon={Compass}
          title="Halaman tidak ditemukan"
          description="Tautan yang Anda buka mungkin sudah dipindahkan atau tidak pernah ada."
          action={
            <>
              <Link to="/" className={buttonClass('primary', 'md')}>
                <ArrowLeft className="size-4" aria-hidden="true" /> Dashboard
              </Link>
              <Link to="/live" className={buttonClass('secondary', 'md')}>
                Halaman live
              </Link>
            </>
          }
        />
      </div>
    </div>
  );
}
