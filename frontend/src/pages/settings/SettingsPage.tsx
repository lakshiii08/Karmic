import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Bell,
  Building2,
  CheckCircle2,
  Globe,
  KeyRound,
  ScrollText,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import FormField from '../../components/forms/FormField';
import Avatar from '../../components/common/Avatar';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useToast } from '../../contexts/ToastContext';
import { DEFAULT_NOTIFICATION_PREFERENCES, type AssistLanguage, type NotificationPreferences } from '../../types';
import { formatDate } from '../../utils/formatters';

const ROLE_LABEL: Record<string, string> = { admin: 'Admin', supervisor: 'Supervisor', worker: 'Worker' };

// ---------------------------------------------------------------------------
// Profile section
// ---------------------------------------------------------------------------

const profileSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name"),
});
type ProfileFormValues = z.infer<typeof profileSchema>;

function ProfileSection() {
  const { user, updateProfile } = useAuth();
  const { sites } = useAppData();
  const { notify } = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProfileFormValues>({ resolver: zodResolver(profileSchema), defaultValues: { name: user?.name ?? '' } });

  if (!user) return null;

  const site = sites.find((s) => s.id === user.siteId);

  const onSubmit = async (values: ProfileFormValues) => {
    updateProfile({ name: values.name });
    notify('success', 'Profile updated.');
    reset(values);
  };

  return (
    <Card>
      <CardHeader title="Profile" subtitle="Your basic account information." />
      <div className="flex items-center gap-4 mb-5">
        <Avatar name={user.name} color={user.avatarColor} size={52} />
        <div>
          <p className="text-base font-semibold text-ink-900">{user.name}</p>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <Badge tone="karmic">{ROLE_LABEL[user.role]}</Badge>
            <Badge tone={user.active ? 'success' : 'neutral'}>{user.active ? 'Active' : 'Deactivated'}</Badge>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="Full name" htmlFor="name" error={errors.name?.message}>
          <input id="name" className="input" {...register('name')} />
        </FormField>

        <div className="grid sm:grid-cols-2 gap-4">
          <FormField label="Phone number" hint="Registered sign-in number — contact your site administrator to change it.">
            <input className="input bg-ink-50 text-ink-500" value={user.phone} disabled readOnly />
          </FormField>
          <FormField label="Worksite" hint={site ? undefined : 'Not assigned to a specific worksite.'}>
            <input className="input bg-ink-50 text-ink-500" value={site?.name ?? '—'} disabled readOnly />
          </FormField>
        </div>

        <p className="text-xs text-ink-400">Member since {formatDate(user.joinedOn)}</p>

        <div className="flex justify-end pt-1">
          <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Security section — change PIN
// ---------------------------------------------------------------------------

const pinSchema = z
  .object({
    currentPin: z.string().trim().min(4, 'Enter your current PIN').max(6),
    newPin: z
      .string()
      .trim()
      .min(4, 'New PIN must be 4-6 digits')
      .max(6, 'New PIN must be 4-6 digits')
      .regex(/^\d+$/, 'PIN must contain digits only'),
    confirmPin: z.string().trim(),
  })
  .refine((data) => data.newPin === data.confirmPin, {
    message: 'PINs do not match',
    path: ['confirmPin'],
  })
  .refine((data) => data.newPin !== data.currentPin, {
    message: 'New PIN must be different from your current PIN',
    path: ['newPin'],
  });
type PinFormValues = z.infer<typeof pinSchema>;

function SecuritySection() {
  const { changePin } = useAuth();
  const { notify } = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PinFormValues>({ resolver: zodResolver(pinSchema) });

  const onSubmit = (values: PinFormValues) => {
    const result = changePin(values.currentPin, values.newPin);
    notify(result.success ? 'success' : 'error', result.message);
    if (result.success) reset();
  };

  return (
    <Card>
      <CardHeader title="Security" subtitle="Change the PIN used to sign in on this and other devices." />
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="Current PIN" htmlFor="currentPin" error={errors.currentPin?.message}>
          <input id="currentPin" type="password" inputMode="numeric" className="input" {...register('currentPin')} />
        </FormField>
        <div className="grid sm:grid-cols-2 gap-4">
          <FormField label="New PIN" htmlFor="newPin" error={errors.newPin?.message}>
            <input id="newPin" type="password" inputMode="numeric" className="input" {...register('newPin')} />
          </FormField>
          <FormField label="Confirm new PIN" htmlFor="confirmPin" error={errors.confirmPin?.message}>
            <input id="confirmPin" type="password" inputMode="numeric" className="input" {...register('confirmPin')} />
          </FormField>
        </div>
        <div className="flex justify-end pt-1">
          <Button type="submit" variant="secondary" icon={<KeyRound size={15} />} loading={isSubmitting}>
            Update PIN
          </Button>
        </div>
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Preferences section — language + notifications
// ---------------------------------------------------------------------------

function PreferencesSection() {
  const { user, updateProfile } = useAuth();
  const { notify } = useToast();
  if (!user) return null;

  const language: AssistLanguage = user.language ?? 'en';
  const notifications: NotificationPreferences = user.notificationPreferences ?? DEFAULT_NOTIFICATION_PREFERENCES;

  const setLanguage = (lng: AssistLanguage) => {
    updateProfile({ language: lng });
    notify('success', lng === 'en' ? 'Language set to English.' : 'भाषा हिंदी में सेट की गई।');
  };

  const toggleNotification = (key: keyof NotificationPreferences) => {
    const next = { ...notifications, [key]: !notifications[key] };
    updateProfile({ notificationPreferences: next });
  };

  const NOTIF_ITEMS: { key: keyof NotificationPreferences; label: string; description: string }[] = [
    { key: 'attendanceUpdates', label: 'Attendance updates', description: 'Check-ins, check-outs, and acknowledgements.' },
    { key: 'paymentUpdates', label: 'Payments & advances', description: 'Payments recorded and advance/deduction activity.' },
    { key: 'disputesAndConflicts', label: 'Disputes & conflicts', description: 'New disputes and sync conflicts needing attention.' },
  ];

  return (
    <Card>
      <CardHeader title="Preferences" subtitle="Language and notification preferences for your account." />

      <div className="mb-5">
        <p className="label flex items-center gap-1.5">
          <Globe size={14} /> App language
        </p>
        <div className="inline-flex rounded-lg border border-ink-200 p-0.5">
          {(['en', 'hi'] as AssistLanguage[]).map((lng) => (
            <button
              key={lng}
              type="button"
              onClick={() => setLanguage(lng)}
              className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors ${
                language === lng ? 'bg-karmic-700 text-white' : 'text-ink-500 hover:text-ink-700'
              }`}
              aria-pressed={language === lng}
            >
              {lng === 'en' ? 'English' : 'हिंदी'}
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-400 mt-1.5">Used for Karmic Assist and wherever the app offers a translated view.</p>
      </div>

      <div>
        <p className="label flex items-center gap-1.5 mb-2">
          <Bell size={14} /> Notifications
        </p>
        <div className="divide-y divide-ink-100 rounded-lg border border-ink-100">
          {NOTIF_ITEMS.map((item) => (
            <label key={item.key} className="flex items-start gap-3 px-4 py-3 cursor-pointer">
              <input
                type="checkbox"
                checked={notifications[item.key]}
                onChange={() => toggleNotification(item.key)}
                className="mt-0.5 h-4 w-4 rounded border-ink-300 text-karmic-700 focus:ring-karmic-500"
              />
              <span>
                <span className="block text-sm font-medium text-ink-800">{item.label}</span>
                <span className="block text-xs text-ink-400">{item.description}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Admin-only: organization settings + quick links to site/policy management
// ---------------------------------------------------------------------------

const orgSchema = z.object({
  orgName: z.string().trim().min(2, 'Enter an organization name'),
  supportContact: z.string().trim().min(5, 'Enter a support phone number or email'),
  defaultLanguage: z.enum(['en', 'hi']),
});
type OrgFormValues = z.infer<typeof orgSchema>;

function OrganizationSection() {
  const { orgSettings, updateOrgSettings, sites, wagePolicies } = useAppData();
  const { notify } = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<OrgFormValues>({ resolver: zodResolver(orgSchema), defaultValues: orgSettings });

  const onSubmit = (values: OrgFormValues) => {
    updateOrgSettings(values);
    notify('success', 'Organization settings saved.');
    reset(values);
  };

  const activeSites = sites.filter((s) => s.status === 'active').length;
  const currentPolicies = wagePolicies.filter((p) => p.effectiveTo === null).length;

  return (
    <>
      <Card>
        <CardHeader
          title="Organization settings"
          subtitle="Visible across the app — admin only."
          action={<Badge tone="karmic" icon={<ShieldCheck size={12} />}>Admin</Badge>}
        />
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField label="Organization name" htmlFor="orgName" error={errors.orgName?.message}>
            <input id="orgName" className="input" {...register('orgName')} />
          </FormField>
          <FormField label="Support contact" htmlFor="supportContact" error={errors.supportContact?.message} hint="Shown to workers/supervisors who need help, e.g. a helpline number or email.">
            <input id="supportContact" className="input" {...register('supportContact')} />
          </FormField>
          <FormField label="Default language for new accounts" htmlFor="defaultLanguage" error={errors.defaultLanguage?.message}>
            <select id="defaultLanguage" className="input" {...register('defaultLanguage')}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
            </select>
          </FormField>
          <div className="flex justify-end pt-1">
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
              Save organization settings
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader title="Worksites & wage policies" subtitle="Managed on their own pages to keep every change versioned and auditable." />
        <div className="grid sm:grid-cols-2 gap-4">
          <a
            href="/admin/worksites"
            className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 p-4 hover:border-karmic-300 hover:bg-karmic-50/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-karmic-50 text-karmic-700 p-2.5">
                <Building2 size={18} />
              </div>
              <div>
                <p className="text-sm font-medium text-ink-900">Worksites</p>
                <p className="text-xs text-ink-400">{activeSites} active worksite{activeSites === 1 ? '' : 's'}</p>
              </div>
            </div>
          </a>
          <a
            href="/admin/wage-policies"
            className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 p-4 hover:border-karmic-300 hover:bg-karmic-50/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-wage-100 text-wage-800 p-2.5">
                <ScrollText size={18} />
              </div>
              <div>
                <p className="text-sm font-medium text-ink-900">Wage policies</p>
                <p className="text-xs text-ink-400">{currentPolicies} currently in effect</p>
              </div>
            </div>
          </a>
        </div>
        <p className="text-xs text-ink-400 mt-4">
          Rates and effective dates are versioned so past wage statements stay reproducible — edit them from their
          dedicated pages, not from Settings.
        </p>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function SettingsPage() {
  const { user } = useAuth();

  if (!user) {
    return (
      <EmptyState
        icon={<UserIcon size={22} />}
        title="Unable to load your profile"
        description="Please sign in again to view your settings."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your profile, security, and preferences."
        action={<Badge tone="success" icon={<CheckCircle2 size={12} />}>Signed in as {ROLE_LABEL[user.role]}</Badge>}
      />

      <div className="grid gap-6 lg:grid-cols-2 items-start">
        <div className="space-y-6">
          <ProfileSection />
          <SecuritySection />
        </div>
        <div className="space-y-6">
          <PreferencesSection />
          {user.role === 'admin' && <OrganizationSection />}
        </div>
      </div>
    </div>
  );
}
