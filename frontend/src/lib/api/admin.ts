import { api } from '../apiClient';
import type { UserResponseWire, SiteResponseWire, WagePolicyResponseWire, AdminDashboardWire } from './wireTypes';

export interface UserCreateWire {
  name: string;
  phone: string;
  role: 'worker' | 'supervisor' | 'admin';
  password: string;
  pin?: string | null;
  site_id?: string | null;
}

export function createWorker(data: UserCreateWire) {
  return api.post<UserResponseWire>('/admin/workers', data);
}

export function listWorkers(params?: { skip?: number; limit?: number; role?: string; site_id?: string }) {
  return api.get<UserResponseWire[]>('/admin/workers', { query: { ...params, limit: params?.limit ?? 100 } });
}

export function updateWorker(id: string, data: { name?: string; site_id?: string; active?: boolean }) {
  return api.patch<UserResponseWire>(`/admin/workers/${id}`, data);
}

export function deactivateWorker(id: string) {
  return api.delete<UserResponseWire>(`/admin/workers/${id}`);
}

export interface SiteCreateWire {
  name: string;
  location: string;
  supervisor_id?: string | null;
}

export function createSite(data: SiteCreateWire) {
  return api.post<SiteResponseWire>('/admin/sites', data);
}

export function listSites() {
  return api.get<SiteResponseWire[]>('/admin/sites');
}

export interface WagePolicyCreateWire {
  site_id: string;
  wage_type: 'daily' | 'hourly' | 'piece_rate';
  base_rate: string;
  overtime_multiplier?: string;
  task_type?: string | null;
  effective_from: string;
}

export function createWagePolicy(data: WagePolicyCreateWire) {
  return api.post<WagePolicyResponseWire>('/admin/wage-policies', data);
}

export function listWagePolicies(siteId?: string) {
  return api.get<WagePolicyResponseWire[]>('/admin/wage-policies', { query: { site_id: siteId } });
}

export function getDashboard() {
  return api.get<AdminDashboardWire>('/admin/dashboard');
}
