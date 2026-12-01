import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import { App } from '@/app/app'
import type { RegisterRequest, RegisterResponse } from '@/types/api'
import { mockAccessToken } from './mocks/handlers'
import { server } from './mocks/server'

it('retries a cold-start response without sending the saved token', async () => {
  let probes = 0
  localStorage.setItem('wishlist.accessToken', mockAccessToken)
  window.history.replaceState(null, '', '/login')
  server.use(
    http.get('*/api/health', ({ request }) => {
      expect(request.headers.get('Authorization')).toBeNull()
      probes += 1
      return probes === 1
        ? new HttpResponse('<html>Starting</html>', { status: 503 })
        : HttpResponse.json({ status: 'ok', timestamp: 'test-time' })
    }),
  )
  render(<App />)

  expect(screen.getByRole('status')).toHaveTextContent('Waking up Wishlist')
  expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull()
  expect(
    await screen.findByRole(
      'heading',
      { name: 'Your Wishlist' },
      { timeout: 3_000 },
    ),
  ).toBeVisible()
  expect(probes).toBe(2)
})

it('offers a new health check and preserves a direct registration link', async () => {
  server.use(
    http.get('*/api/health', () => new HttpResponse(null, { status: 404 }), {
      once: true,
    }),
  )
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/register')
  render(<App />)

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t reach the Wishlist server',
  )
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(
    await screen.findByRole('heading', { name: 'Create an account' }),
  ).toBeVisible()
})

it('cancels a stalled health request and retries it', async () => {
  vi.useFakeTimers()
  try {
    let stalledSignal: AbortSignal | undefined
    server.use(
      http.get('*/api/health', async ({ request }) => {
        if (stalledSignal) {
          return HttpResponse.json({ status: 'ok', timestamp: 'test-time' })
        }
        stalledSignal = request.signal
        await new Promise<void>((resolve) =>
          request.signal.addEventListener('abort', () => resolve(), {
            once: true,
          }),
        )
        return new HttpResponse(null, { status: 503 })
      }),
    )
    render(<App />)

    await act(() => vi.advanceTimersByTimeAsync(9_999))
    expect(stalledSignal?.aborted).toBe(false)
    expect(screen.getByRole('status')).toHaveTextContent('Waking up Wishlist')

    await act(() => vi.advanceTimersByTimeAsync(1_001))
    expect(stalledSignal?.aborted).toBe(true)
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeVisible()
  } finally {
    vi.useRealTimers()
  }
})

it('ends automatic retries when the startup window expires', async () => {
  vi.useFakeTimers()
  try {
    server.use(
      http.get('*/api/health', () => new HttpResponse(null, { status: 503 })),
    )
    render(<App />)

    await act(() => vi.advanceTimersByTimeAsync(119_999))
    expect(screen.getByRole('status')).toHaveTextContent('Waking up Wishlist')

    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(screen.getByRole('alert')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
  } finally {
    vi.useRealTimers()
  }
})

it('opens login from the root, restores the session, and signs out', async () => {
  const user = userEvent.setup()
  const app = render(<App />)

  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeVisible()
  expect(window.location.pathname).toBe('/login')
  await user.type(screen.getByLabelText('Email'), 'test@example.com')
  await user.type(screen.getByLabelText('Password'), 'test-password')
  await user.click(screen.getByRole('button', { name: 'Log in' }))

  expect(
    await screen.findByRole('heading', { name: 'Your Wishlist' }),
  ).toBeVisible()
  expect(localStorage.getItem('wishlist.accessToken')).toBe(mockAccessToken)

  const navigation = within(screen.getByRole('navigation', { name: 'Main' }))
  await user.click(navigation.getByRole('link', { name: 'My wishes' }))
  expect(navigation.getByRole('link', { name: 'My wishes' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  expect(navigation.getByRole('link', { name: 'Profile' })).toHaveAttribute(
    'href',
    '/profile',
  )
  await user.click(navigation.getByRole('link', { name: 'Groups' }))
  expect(navigation.getByRole('link', { name: 'Groups' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  expect(screen.getByRole('heading', { name: 'Groups' })).toBeVisible()
  app.unmount()
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Groups' })).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeVisible()
  expect(window.location.pathname).toBe('/login')
  expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull()
  expect(localStorage.getItem('wishlist.accessToken')).toBeNull()
  await user.click(screen.getByRole('link', { name: 'Wishlist' }))
  expect(
    screen.getByRole('heading', { name: 'Share your gift wishlist' }),
  ).toBeVisible()
})

it('validates registration, submits it, and prefills the login email', async () => {
  const email = 'new@example.com'
  let submitted: RegisterRequest | undefined
  server.use(
    http.post<never, RegisterRequest, RegisterResponse>(
      '*/api/auth/register',
      async ({ request }) => {
        submitted = await request.json()
        return HttpResponse.json(
          { id: 'new-user', email, name: submitted.name },
          { status: 201 },
        )
      },
    ),
  )
  const user = userEvent.setup()
  render(<App />)
  await user.click(
    await screen.findByRole('link', { name: 'Create an account' }),
  )
  expect(
    screen.getByRole('heading', { name: 'Create an account' }),
  ).toBeVisible()
  const submit = screen.getByRole('button', { name: 'Create account' })
  const name = screen.getByLabelText('Name')
  expect(name).toBeRequired()

  await user.click(submit)
  expect(await screen.findByText('Enter a valid email address.')).toBeVisible()
  expect(screen.getByText('Use at least 8 characters.')).toBeVisible()
  expect(screen.getByText('Enter your name.')).toBeVisible()
  expect(submitted).toBeUndefined()

  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Password'), 'test-password')
  await user.type(name, '   ')
  await user.click(submit)
  expect(screen.getByText('Enter your name.')).toBeVisible()
  expect(submitted).toBeUndefined()

  await user.clear(name)
  await user.type(name, '  Alex  ')
  await user.click(submit)

  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('Account created.')
  expect(screen.getByLabelText('Email')).toHaveValue(email)
  expect(screen.getByLabelText('Password')).toHaveValue('')
  expect(submitted).toEqual({ email, password: 'test-password', name: 'Alex' })
})

it('shows a conflict message when the email is already registered', async () => {
  server.use(
    http.post(
      '*/api/auth/register',
      () => new HttpResponse(null, { status: 409 }),
    ),
  )
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/register')
  render(<App />)
  await user.type(await screen.findByLabelText('Name'), 'Alex')
  const email = screen.getByLabelText('Email')
  await user.type(email, 'test@example.com')
  await user.type(screen.getByLabelText('Password'), 'test-password')
  await user.click(screen.getByRole('button', { name: 'Create account' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'An account already uses this email.',
  )
  expect(email).toHaveAccessibleDescription(
    'An account already uses this email. Log in or use a different email address.',
  )
  expect(window.location.pathname).toBe('/register')
  await user.clear(email)
  await user.type(email, 'different@example.com')
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each([
  {
    reason: 'validation details from the API',
    response: () =>
      HttpResponse.json(
        { message: ['Enter a valid email address.', 'Enter your name.'] },
        { status: 400 },
      ),
    message: 'Enter a valid email address. Enter your name.',
  },
  {
    reason: 'a bad request without details',
    response: () => new HttpResponse(null, { status: 400 }),
    message: 'Check your name, email, and password, then try again.',
  },
  {
    reason: 'rate limiting',
    response: () => new HttpResponse(null, { status: 429 }),
    message: 'Too many attempts. Wait a moment before trying again.',
  },
  {
    reason: 'a connection failure',
    response: () => HttpResponse.error(),
    message: 'Couldn’t reach the server. Check your connection and try again.',
  },
  {
    reason: 'an unexpected server error',
    response: () =>
      HttpResponse.json({ message: 'Internal stack trace' }, { status: 500 }),
    message: 'Account creation failed. Please try again.',
  },
])(
  'shows actionable registration feedback for $reason',
  async ({ response, message }) => {
    server.use(http.post('*/api/auth/register', response))
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/register')
    render(<App />)
    await user.type(await screen.findByLabelText('Name'), 'Alex')
    await user.type(screen.getByLabelText('Email'), 'new@example.com')
    await user.type(screen.getByLabelText('Password'), 'test-password')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('Email')).toHaveValue('new@example.com')
    expect(window.location.pathname).toBe('/register')
  },
)

it('requires login for protected pages and shows rejected credentials', async () => {
  server.use(
    http.post(
      '*/api/auth/login',
      () => new HttpResponse(null, { status: 401 }),
    ),
  )
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/groups')
  render(<App />)

  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeVisible()
  expect(window.location.pathname).toBe('/login')
  await user.type(screen.getByLabelText('Email'), 'test@example.com')
  await user.type(screen.getByLabelText('Password'), 'wrong-password')
  await user.click(screen.getByRole('button', { name: 'Log in' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Email or password is incorrect.',
  )
  expect(window.location.pathname).toBe('/login')
  expect(localStorage.getItem('wishlist.accessToken')).toBeNull()
})
