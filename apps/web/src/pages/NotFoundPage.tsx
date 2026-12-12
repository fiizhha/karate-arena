import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { buttonClass, EmptyState } from '../components/ui';

export function NotFoundPage() {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-6">
      <div className="w-full max-w-lg">
        <EmptyState
          icon={Compass}
          title="Halaman tidak ditemukan"
          description="Tautan yang Anda buka mungkin sudah dipindahkan atau tidak pernah ada."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link to="/" className={buttonClass('primary', 'md')}>
                <ArrowLeft className="size-4" /> Dashboard
              </Link>
              <Link to="/live" className={buttonClass('secondary', 'md')}>
                Halaman live
              </Link>
            </div>
          }
        />
      </div>
    </div>
  );
}
