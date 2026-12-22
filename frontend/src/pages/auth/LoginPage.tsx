import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck, Users, HardHat, UserCog, CheckCircle2, XCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import type { Role } from '../../types';
import Button from '../../components/common/Button';

const schema = z.object({
  phone: z
    .string()
    .trim()
    .min(10, 'Enter a valid 10-digit phone number')
    .max(10, 'Enter a valid 10-digit phone number')
    .regex(/^\d+$/, 'Phone number must contain digits only'),
  pin: z
    .string()
    .trim()
    .min(4, 'PIN must be at least 4 digits')
    .max(6, 'PIN must be at most 6 digits')
    .regex(/^\d+$/, 'PIN must contain digits only'),
});

type FormValues = z.infer<typeof schema>;

const ROLE_OPTIONS: { role: Role; label: string; icon: typeof Users; demoPhone: string; demoPin: string }[] = [
  { role: 'worker', label: 'Worker', icon: HardHat, demoPhone: '9811100001', demoPin: '0000' },
  { role: 'supervisor', label: 'Supervisor', icon: Users, demoPhone: '9800000011', demoPin: '1111' },
  { role: 'admin', label: 'Admin', icon: UserCog, demoPhone: '9800000001', demoPin: '1234' },
];

const HOME_BY_ROLE: Record<Role, string> = { admin: '/admin', supervisor: '/supervisor', worker: '/worker' };

export default function LoginPage() {
  const { user, isLoading, login } = useAuth();
  const [role, setRole] = useState<Role>('worker');
  const [showPin, setShowPin] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  if (isLoading) return null;
  if (user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  const activeOption = ROLE_OPTIONS.find((o) => o.role === role)!;

  const onSubmit = async (values: FormValues) => {
    setFeedback(null);
    const result = await login(role, values.phone, values.pin);
    setFeedback({ type: result.success ? 'success' : 'error', message: result.message });
    if (!result.success) reset({ ...values, pin: '' });
  };

  const fillDemo = () => {
    reset({ phone: activeOption.demoPhone, pin: activeOption.demoPin });
    setFeedback(null);
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-ink-50">
      {/* Brand panel */}
      <div className="hidden lg:flex flex-col justify-between bg-karmic-950 text-white px-12 py-12 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-karmic-800/40 blur-3xl" />
        <div className="absolute -left-10 bottom-0 h-64 w-64 rounded-full bg-wage-500/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="rounded-xl bg-white/10 p-2.5">
            <svg width="24" height="24" viewBox="0 0 48 48" fill="none">
              <path d="M14 12v24M14 24l12-12M14 24l12 12" stroke="#FFBD4F" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <span className="text-xl font-bold tracking-tight">KARMIC</span>
        </div>

        <div className="relative max-w-md">
          <h1 className="text-3xl font-semibold leading-tight mb-3">Every Work Counts.<br />Every Wage Matters.</h1>
          <p className="text-karmic-200 text-sm leading-relaxed">
            An offline-first accountability system for wages and work logs on informal construction
            sites, seasonal workshops, and field crews — built so no record can be silently changed.
          </p>
          <ul className="mt-6 space-y-3 text-sm text-karmic-100">
            <li className="flex items-center gap-2.5">
              <ShieldCheck size={16} className="text-wage-400 shrink-0" />
              Append-only TrustLedger — every action is auditable, nothing is overwritten
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck size={16} className="text-wage-400 shrink-0" />
              Works fully offline on-site, syncs when connectivity returns
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck size={16} className="text-wage-400 shrink-0" />
              Wages computed deterministically — never guessed, never by AI
            </li>
          </ul>
        </div>

        <p className="relative text-xs text-karmic-400">Every entry is saved to the KARMIC server and recorded in the TrustLedger.</p>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2.5 mb-8 justify-center">
            <div className="rounded-lg bg-karmic-900 p-2">
              <svg width="18" height="18" viewBox="0 0 48 48" fill="none">
                <path d="M14 12v24M14 24l12-12M14 24l12 12" stroke="#FFBD4F" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <span className="text-lg font-bold text-ink-900">KARMIC</span>
          </div>

          <h2 className="text-xl font-semibold text-ink-900 mb-1">Sign in to your account</h2>
          <p className="text-sm text-ink-500 mb-6">Select your role and enter your phone number and PIN.</p>

          <div className="grid grid-cols-3 gap-2 mb-6">
            {ROLE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isActive = opt.role === role;
              return (
                <button
                  key={opt.role}
                  type="button"
                  onClick={() => {
                    setRole(opt.role);
                    setFeedback(null);
                    reset({ phone: '', pin: '' });
                  }}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-medium transition-all ${
                    isActive
                      ? 'border-karmic-600 bg-karmic-50 text-karmic-800 shadow-sm'
                      : 'border-ink-200 text-ink-500 hover:border-ink-300 hover:bg-ink-50'
                  }`}
                  aria-pressed={isActive}
                >
                  <Icon size={18} />
                  {opt.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <div>
              <label htmlFor="phone" className="label">
                Phone number
              </label>
              <input
                id="phone"
                type="tel"
                inputMode="numeric"
                placeholder="10-digit phone number"
                className="input"
                {...register('phone')}
              />
              {errors.phone && <p className="mt-1.5 text-xs text-danger">{errors.phone.message}</p>}
            </div>

            <div>
              <label htmlFor="pin" className="label">
                PIN
              </label>
              <div className="relative">
                <input
                  id="pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  placeholder="4-6 digit PIN"
                  className="input pr-10"
                  {...register('pin')}
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.pin && <p className="mt-1.5 text-xs text-danger">{errors.pin.message}</p>}
            </div>

            {feedback && (
              <div
                role="alert"
                className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm ${
                  feedback.type === 'success' ? 'bg-karmic-50 text-karmic-700' : 'bg-red-50 text-red-700'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
                ) : (
                  <XCircle size={16} className="mt-0.5 shrink-0" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}

            <Button type="submit" className="w-full" loading={isSubmitting} size="lg">
              Sign in as {activeOption.label}
            </Button>
          </form>

          <button
            onClick={fillDemo}
            type="button"
            className="mt-4 w-full text-center text-xs text-ink-400 hover:text-karmic-700 underline underline-offset-2"
          >
            Use demo {activeOption.label.toLowerCase()} credentials
          </button>

          <p className="mt-6 text-center text-xs text-ink-400">
            Don&apos;t have an account? Contact your site administrator — accounts are created for you, there&apos;s
            no self sign-up.
          </p>
        </div>
      </div>
    </div>
  );
}
