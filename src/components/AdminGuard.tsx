import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/auth/AuthContext';
import { ShieldOff, ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

export default function AdminGuard({ children }: Props) {
  const { isAdmin, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
        <div className="w-14 h-14 rounded-2xl bg-danger/10 flex items-center justify-center mb-4">
          <ShieldOff className="w-7 h-7 text-danger" />
        </div>
        <h1 className="text-lg font-semibold text-heading mb-2">Admin Access Required</h1>
        <p className="text-sm text-muted max-w-sm mb-6">
          You don't have permission to view this page. Admin access is managed through your organization's Okta groups.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
