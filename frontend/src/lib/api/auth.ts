import { api } from '../apiClient';
import type { TokenWire, UserResponseWire, DeviceResponseWire } from './wireTypes';

export function login(phone: string, password: string) {
  return api.post<TokenWire>('/auth/login', { phone, password }, { auth: false });
}

export function me() {
  return api.get<UserResponseWire>('/auth/me');
}

export function registerDevice(fingerprint: string, publicKey?: string) {
  return api.post<DeviceResponseWire>('/auth/device', { fingerprint, public_key: publicKey ?? null });
}
