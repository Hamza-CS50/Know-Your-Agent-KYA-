import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft } from 'lucide-react';
import { ApiError } from '../../api/client';
import { useAuth } from '../auth/AuthContext';
import { BrandMark } from '../../components/ui/BrandMark';
import { Button } from '../../components/ui/Button';
import { InlineAlert } from '../../components/ui/Surface';

const LoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const RegisterSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name is required.'),
  organizationName: z.string().trim().min(2, 'Organization name is required.'),
  domain: z.string().trim().max(160).optional(),
  email: z.string().trim().email('Enter a valid work email.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
});

export function LoginPage({
  defaultMode = 'login',
  onSuccess,
  onNavigate,
}: {
  defaultMode?: 'login' | 'register';
  onSuccess: () => void;
  onNavigate: (path: string) => void;
}) {
  const { login, register: registerAccount } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loginForm = useForm<z.infer<typeof LoginSchema>>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { email: '', password: '' },
  });

  const regForm = useForm<z.infer<typeof RegisterSchema>>({
    resolver: zodResolver(RegisterSchema),
    defaultValues: { displayName: '', organizationName: '', domain: '', email: '', password: '' },
  });

  const handleLogin = loginForm.handleSubmit(async (vals) => {
    setError(null);
    setSubmitting(true);
    try {
      await login(vals.email, vals.password);
      onSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  });

  const handleRegister = regForm.handleSubmit(async (vals) => {
    setError(null);
    setSubmitting(true);
    try {
      await registerAccount({
        email: vals.email,
        password: vals.password,
        displayName: vals.displayName,
        organizationName: vals.organizationName,
        domain: vals.domain || undefined,
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Workspace registration failed.');
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#ECEEF2] flex flex-col justify-center items-center px-5 py-12">
      <div className="w-full max-w-[400px] space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <BrandMark size={20} />
            <span className="font-display text-sm font-bold tracking-[-0.02em]">KYA</span>
          </button>
          <Button
            variant="ghost"
            size="xs"
            icon={<ArrowLeft className="w-3 h-3" />}
            onClick={() => onNavigate('/')}
          >
            Home
          </Button>
        </div>

        <div className="bg-[#0F1115] border border-white/[0.09] rounded-lg p-6 space-y-5">
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-[#ECEEF2]">
              {mode === 'login' ? 'Sign in to workspace' : 'Create isolated workspace'}
            </h1>
            <p className="text-xs text-[#9BA3B4]">
              {mode === 'login'
                ? 'Authenticate with your organization credentials to manage agent trust.'
                : 'Provisions a tenant-isolated organization with an Owner account and audit chain.'}
            </p>
          </div>

          <div className="grid grid-cols-2 p-0.5 rounded-md bg-[#0A0B0E] border border-white/[0.07]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-[5px] transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white/[0.09] text-[#ECEEF2]' : 'text-[#6C7486] hover:text-[#9BA3B4]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-[5px] transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-white/[0.09] text-[#ECEEF2]' : 'text-[#6C7486] hover:text-[#9BA3B4]'
              }`}
            >
              Register
            </button>
          </div>

          {error && <InlineAlert tone="error">{error}</InlineAlert>}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="kya-label" htmlFor="login-email">
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  className="kya-input"
                  placeholder="name@company.com"
                  {...loginForm.register('email')}
                />
                {loginForm.formState.errors.email && (
                  <p className="text-[11px] text-[#F08080] mt-1">
                    {loginForm.formState.errors.email.message}
                  </p>
                )}
              </div>
              <div>
                <label className="kya-label" htmlFor="login-password">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  className="kya-input"
                  {...loginForm.register('password')}
                />
                {loginForm.formState.errors.password && (
                  <p className="text-[11px] text-[#F08080] mt-1">
                    {loginForm.formState.errors.password.message}
                  </p>
                )}
              </div>
              <Button type="submit" variant="primary" size="md" className="w-full" loading={submitting}>
                Sign In
              </Button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className="kya-label" htmlFor="reg-display">
                  Full Name
                </label>
                <input id="reg-display" className="kya-input" {...regForm.register('displayName')} />
                {regForm.formState.errors.displayName && (
                  <p className="text-[11px] text-[#F08080] mt-1">
                    {regForm.formState.errors.displayName.message}
                  </p>
                )}
              </div>
              <div>
                <label className="kya-label" htmlFor="reg-org">
                  Organization Name
                </label>
                <input id="reg-org" className="kya-input" {...regForm.register('organizationName')} />
                {regForm.formState.errors.organizationName && (
                  <p className="text-[11px] text-[#F08080] mt-1">
                    {regForm.formState.errors.organizationName.message}
                  </p>
                )}
              </div>
              <div>
                <label className="kya-label" htmlFor="reg-org-domain">
                  Domain (optional)
                </label>
                <input
                  id="reg-org-domain"
                  className="kya-input font-mono"
                  placeholder="company.com"
                  {...regForm.register('domain')}
                />
              </div>
              <div>
                <label className="kya-label" htmlFor="reg-email">
                  Work Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  className="kya-input"
                  {...regForm.register('email')}
                />
                {regForm.formState.errors.email && (
                  <p className="text-[11px] text-[#F08080] mt-1">
                    {regForm.formState.errors.email.message}
                  </p>
                )}
              </div>
              <div>
                <label className="kya-label" htmlFor="reg-password">
                  Password (min 8 chars)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  className="kya-input"
                  {...regForm.register('password')}
                />
                {regForm.formState.errors.password && (
                  <p className="text-[11px] text-[#F08080] mt-1">
                    {regForm.formState.errors.password.message}
                  </p>
                )}
              </div>
              <Button type="submit" variant="primary" size="md" className="w-full" loading={submitting}>
                Create Workspace
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
