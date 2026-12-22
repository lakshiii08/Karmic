// Device identity for offline sync. A device registration is scoped to the
// authenticated KARMIC user, so a shared browser cannot accidentally reuse a
// stale server device belonging to somebody else. Registration is performed
// again before writes/syncs: the backend's endpoint is idempotent and this
// repairs browser IDs invalidated by a local development database reset.

import { registerDevice } from './api/auth';

function fingerprintKey(userId: string): string {
  return `karmic.device.fingerprint.${userId}`;
}

function deviceIdKey(userId: string): string {
  return `karmic.device.id.${userId}`;
}

function getOrCreateFingerprint(userId: string): string {
  const key = fingerprintKey(userId);
  let fingerprint = localStorage.getItem(key);
  if (!fingerprint) {
    fingerprint = `device-${crypto.randomUUID()}`;
    localStorage.setItem(key, fingerprint);
  }
  return fingerprint;
}

export function getCachedDeviceId(userId: string | undefined): string | null {
  return userId ? localStorage.getItem(deviceIdKey(userId)) : null;
}

export function clearCachedDeviceRegistration(userId: string | undefined): void {
  if (!userId) return;
  localStorage.removeItem(deviceIdKey(userId));
}

/**
 * Confirm the registration with the server and return the real server ID.
 * Do not trust a cached ID after a database reset or account change.
 */
export async function ensureDeviceRegistered(userId: string): Promise<string> {
  const device = await registerDevice(getOrCreateFingerprint(userId));
  localStorage.setItem(deviceIdKey(userId), device.id);
  return device.id;
}
