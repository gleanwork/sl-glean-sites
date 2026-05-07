import { Link } from 'react-router-dom';
import { useThemeStore } from '@/lib/store/theme-store';
import { useAuth } from '@/lib/auth/AuthContext';
import { Sun, Moon, LayoutGrid, LogOut, Shield } from 'lucide-react';

export default function Header() {
  const { theme, toggleTheme } = useThemeStore();
  const { user, isAdmin, signOut } = useAuth();

  return (
    <header className="h-14 bg-surface border-b border-border flex items-center justify-between px-4 sm:px-6 sticky top-0 z-50">
      <div className="flex items-center gap-6">
        <Link to="/" className="flex items-center gap-2 text-heading font-semibold text-[15px] hover:opacity-80 transition-opacity">
          <div className="w-7 h-7 rounded-lg bg-accent flex items-center justify-center">
            <LayoutGrid className="w-4 h-4 text-white" />
          </div>
          Glean Sites
        </Link>
      </div>

      <div className="flex items-center gap-2">
        {user && (
          <span className="text-xs text-muted mr-2 hidden sm:inline">
            {user.displayName}
          </span>
        )}

        {isAdmin && (
          <Link
            to="/admin"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors"
            title="Admin Dashboard"
          >
            <Shield className="w-4 h-4" />
          </Link>
        )}

        <button
          onClick={toggleTheme}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          onClick={() => signOut()}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          title="Sign out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
