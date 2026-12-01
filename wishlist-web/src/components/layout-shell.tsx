import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/use-auth'

const accountLinks = [
  {
    to: '/wishlist',
    label: 'My wishes',
    icon: 'M4 10h16v10H4z M3 7h18v3H3z M12 7v13 M12 7H8.5A2.5 2.5 0 1 1 11 4.5L12 7z M12 7h3.5A2.5 2.5 0 1 0 13 4.5L12 7z',
  },
  {
    to: '/groups',
    label: 'Groups',
    icon: 'M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M21 20v-2a4 4 0 0 0-3-3.9 M16 4.1a4 4 0 0 1 0 7.8 M13.5 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  },
  {
    to: '/profile',
    label: 'Profile',
    icon: 'M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1 M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  },
]

export function LayoutShell() {
  const { accessToken, setAccessToken } = useAuth()
  const { pathname } = useLocation()
  const isAuthPage = pathname === '/login' || pathname === '/register'

  return (
    <div
      className={`site-shell flex min-h-dvh flex-col ${accessToken ? 'has-mobile-nav' : ''}`}
    >
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-20 focus:rounded-md focus:bg-card focus:p-3"
        href="#main"
      >
        Skip to content
      </a>
      <header className="border-b bg-card">
        <div className="site-container flex min-h-20 flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 font-display text-2xl font-semibold tracking-tight"
          >
            <span className="brand-mark" aria-hidden="true">
              <span className="brand-box" />
            </span>
            Wishlist
          </Link>
          {accessToken ? (
            <nav aria-label="Main" className="account-nav">
              {accountLinks.map(({ to, label, icon }) => (
                <NavLink key={to} to={to} className="account-nav-link">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="size-5 sm:hidden"
                  >
                    <path d={icon} />
                  </svg>
                  {label}
                </NavLink>
              ))}
            </nav>
          ) : null}
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {accessToken ? (
              <Button variant="outline" onClick={() => setAccessToken(null)}>
                Sign out
              </Button>
            ) : !isAuthPage ? (
              <Button asChild variant="outline">
                <Link to="/login">Log in</Link>
              </Button>
            ) : null}
          </div>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="site-container grow py-8 sm:py-12"
      >
        <Outlet />
      </main>
      <footer className="border-t">
        <div className="site-container flex flex-wrap items-center justify-between gap-4 py-5 text-sm text-muted-foreground">
          <span className="font-display text-base font-medium text-foreground">
            Wishlist
          </span>
          <Link className="hover:underline" to="/connection">
            API connection
          </Link>
        </div>
      </footer>
    </div>
  )
}
