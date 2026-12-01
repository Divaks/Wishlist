import type { ComponentProps } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type UseFormRegisterReturn } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import giftBoxes from '@/assets/gift-boxes.webp'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/hooks/use-auth'
import { ApiError } from '@/lib/api/client'
import type {
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
} from '@/types/api'

const loginSchema = z.object({
  email: z
    .email('Enter a valid email address.')
    .max(255, 'Use 255 characters or fewer for your email address.'),
  password: z.string().min(1, 'Enter your password.'),
  name: z.string(),
})

const registerSchema = loginSchema.extend({
  name: z
    .string()
    .trim()
    .min(1, 'Enter your name.')
    .max(100, 'Use 100 characters or fewer.'),
  password: z
    .string()
    .min(8, 'Use at least 8 characters.')
    .refine(
      (password) => new TextEncoder().encode(password).length <= 72,
      'Use a password of 72 bytes or fewer.',
    ),
})

type AuthFieldProps = Pick<
  ComponentProps<typeof Input>,
  'type' | 'autoComplete'
> & {
  label: string
  field: UseFormRegisterReturn
  error?: string
}

function AuthField({ field, label, error, ...inputProps }: AuthFieldProps) {
  const id = field.name
  const errorId = `${id}-error`

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        {...inputProps}
        {...field}
      />
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const isRegister = mode === 'register'
  const { api, setAccessToken } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const registeredEmail =
    typeof location.state?.registeredEmail === 'string'
      ? location.state.registeredEmail
      : undefined
  const submitLabel = isRegister ? 'Create account' : 'Log in'
  const submittingLabel = isRegister ? 'Creating account…' : 'Logging in…'
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(isRegister ? registerSchema : loginSchema),
    defaultValues: {
      email: registeredEmail ?? '',
      name: '',
    },
  })

  const submit = handleSubmit(async ({ email, password, name }) => {
    try {
      if (isRegister) {
        const body: RegisterRequest = { email, password, name }
        await api<RegisterResponse>('/auth/register', {
          method: 'POST',
          json: body,
        })
        void navigate('/login', {
          replace: true,
          state: { registeredEmail: email },
        })
        return
      }

      const { accessToken } = await api<LoginResponse>('/auth/login', {
        method: 'POST',
        json: { email, password },
      })
      setAccessToken(accessToken)
      void navigate('/', { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && !isRegister) {
        setError('root', { message: 'Email or password is incorrect.' })
      } else if (
        error instanceof ApiError &&
        error.status === 409 &&
        isRegister
      ) {
        setError('email', {
          type: 'server',
          message:
            'An account already uses this email. Log in or use a different email address.',
        })
      } else if (isRegister) {
        let message = 'Account creation failed. Please try again.'
        if (error instanceof ApiError && error.status === 400) {
          message =
            error.detail ??
            'Check your name, email, and password, then try again.'
        } else if (error instanceof ApiError && error.status === 429) {
          message = 'Too many attempts. Wait a moment before trying again.'
        } else if (error instanceof TypeError) {
          message =
            'Couldn’t reach the server. Check your connection and try again.'
        }
        setError('root', { message })
      } else {
        setError('root', { message: 'Something went wrong. Please try again.' })
      }
    }
  })

  return (
    <div className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border bg-card md:grid-cols-[0.85fr_1.15fr]">
      <div className="relative hidden bg-secondary md:block">
        <img
          src={giftBoxes}
          alt=""
          className="absolute inset-0 size-full object-cover"
        />
      </div>
      <Card className="gap-6 rounded-none border-0 px-2 py-8 shadow-none sm:p-9">
        <CardHeader>
          <h1 className="page-title">
            {isRegister ? 'Create an account' : 'Log in'}
          </h1>
          {!isRegister && registeredEmail && (
            <p role="status" className="text-sm text-muted-foreground">
              Account created. Log in to continue.
            </p>
          )}
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={submit}>
            <fieldset disabled={isSubmitting} className="space-y-5">
              {isRegister && (
                <AuthField
                  label="Name"
                  autoComplete="name"
                  field={register('name')}
                  error={errors.name?.message}
                />
              )}
              <AuthField
                label="Email"
                type="email"
                autoComplete="email"
                field={register('email')}
                error={errors.email?.message}
              />
              <AuthField
                label="Password"
                type="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                field={register('password')}
                error={errors.password?.message}
              />
              {errors.root && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.root.message}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full">
                {isSubmitting ? submittingLabel : submitLabel}
              </Button>
            </fieldset>
          </form>
          <p className="mt-6 text-sm text-muted-foreground">
            {isRegister ? 'Already have an account?' : 'New to Wishlist?'}{' '}
            <Link
              className="text-link"
              to={isRegister ? '/login' : '/register'}
            >
              {isRegister ? 'Log in' : 'Create an account'}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function LoginPage() {
  return <AuthForm mode="login" />
}

export function RegisterPage() {
  return <AuthForm mode="register" />
}
