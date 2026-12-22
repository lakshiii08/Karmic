import {
  LayoutDashboard,
  Users,
  Building2,
  ScrollText,
  Wallet,
  HandCoins,
  ShieldCheck,
  GitPullRequestArrow,
  BarChart3,
  ClipboardList,
  CalendarCheck,
  Hammer,
  History,
  RefreshCw,
  Sparkles,
  Home,
  Wallet2,
  Receipt,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  /** Compact label for the phone bottom bar, where the full label would be truncated. */
  shortLabel?: string;
  icon: LucideIcon;
  end?: boolean;
}

export const adminNav: NavItem[] = [
  { path: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { path: '/admin/workers', label: 'Workers', icon: Users },
  { path: '/admin/worksites', label: 'Worksites', icon: Building2 },
  { path: '/admin/wage-policies', label: 'Wage Policies', icon: ScrollText },
  { path: '/admin/payments', label: 'Payments', icon: Wallet },
  { path: '/admin/advances', label: 'Advances & Deductions', icon: HandCoins },
  { path: '/admin/ledger', label: 'TrustLedger', icon: ShieldCheck },
  { path: '/admin/conflicts', label: 'Conflicts', icon: GitPullRequestArrow },
  { path: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { path: '/admin/settings', label: 'Settings', icon: Settings },
];

export const supervisorNav: NavItem[] = [
  { path: '/supervisor', label: 'Overview', icon: LayoutDashboard, end: true },
  { path: '/supervisor/workers', label: 'Worker Directory', icon: ClipboardList },
  { path: '/supervisor/attendance', label: 'Attendance', icon: CalendarCheck },
  { path: '/supervisor/work-log', label: 'Work Log', icon: Hammer },
  { path: '/supervisor/sync', label: 'Sync Status', icon: RefreshCw },
  { path: '/supervisor/assist', label: 'Karmic Assist', icon: Sparkles },
  { path: '/supervisor/settings', label: 'Settings', icon: Settings },
];

export const workerNav: NavItem[] = [
  { path: '/worker', label: 'Home', icon: Home, end: true },
  { path: '/worker/history', label: 'History', icon: History },
  { path: '/worker/earnings', label: 'Earnings', icon: Wallet2 },
  { path: '/worker/payments', label: 'Payments & Advances', shortLabel: 'Payments', icon: Receipt },
  { path: '/worker/assist', label: 'Karmic Assist', shortLabel: 'Assist', icon: Sparkles },
  { path: '/worker/settings', label: 'Settings', icon: Settings },
];
