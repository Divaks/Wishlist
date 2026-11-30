import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useMatch } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/use-auth'
import { ApiError, requestApi } from '@/lib/api/client'

export function StartupGate({ children }: { children: ReactNode }) {
  const location = useLocation()
  const [initialLocation] = useState(location)
  const { accessToken } = useAuth()
  const isConnectionPage = useMatch('/connection') !== null
  const [status, setStatus] = useState<'pending' | 'ready' | 'error'>('pending')

  useEffect(() => {
    if (isConnectionPage || status !== 'pending') return

    let stopped = false
    let activeRequest: AbortController | undefined
    let retryTimer: number | undefined
    let retryDelay = 1_000

    function stop() {
      stopped = true
      activeRequest?.abort()
      window.clearTimeout(retryTimer)
    }

    const deadline = window.setTimeout(() => {
      stop()
      setStatus('error')
    }, 120_000)

    async function checkHealth() {
      const request = new AbortController()
      activeRequest = request
      const timeout = window.setTimeout(() => request.abort(), 10_000)

      try {
        const response = await requestApi<unknown>(
          '/health',
          { accessToken: null, onUnauthorized: () => {} },
          {
            signal: request.signal,
            cache: 'no-store',
            credentials: 'omit',
          },
        )
        if (
          !response ||
          typeof response !== 'object' ||
          !('status' in response) ||
          response.status !== 'ok'
        ) {
          throw new Error('The API returned an unexpected health response.')
        }
        if (!stopped) setStatus('ready')
      } catch (error) {
        if (stopped) return
        if (
          error instanceof ApiError &&
          error.status < 500 &&
          error.status !== 429
        ) {
          setStatus('error')
          return
        }
        retryTimer = window.setTimeout(() => void checkHealth(), retryDelay)
        retryDelay = 5_000
      } finally {
        window.clearTimeout(timeout)
        activeRequest = undefined
      }
    }

    void checkHealth()
    return () => {
      stop()
      window.clearTimeout(deadline)
    }
  }, [isConnectionPage, status])

  if (isConnectionPage) return children
  if (status === 'ready') {
    if (
      !accessToken &&
      location === initialLocation &&
      location.pathname === '/'
    ) {
      return <Navigate to="/login" replace />
    }
    return children
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section className="w-full max-w-md space-y-5 rounded-3xl border bg-card p-8 text-center shadow-sm">
        {status === 'pending' ? (
          <div role="status" className="space-y-3">
            <span
              aria-hidden="true"
              className="mx-auto block size-8 rounded-full border-2 border-muted border-t-primary motion-safe:animate-spin"
            />
            <h1 className="page-title">Waking up Wishlist</h1>
            <p className="text-muted-foreground">
              The server may take about a minute to start.
            </p>
          </div>
        ) : (
          <>
            <div role="alert" className="space-y-3">
              <h1 className="page-title">Couldn’t reach the Wishlist server</h1>
              <p className="text-muted-foreground">
                Check your connection and try again.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Button onClick={() => setStatus('pending')}>Try again</Button>
              <Button asChild variant="outline">
                <Link to="/connection">API connection</Link>
              </Button>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
