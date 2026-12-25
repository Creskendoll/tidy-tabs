import type { ManagedGroupRecord } from '../shared/types';
import { MANAGED_GROUPS_KEY } from './storage';

let mutationQueue: Promise<unknown> = Promise.resolve();

function serializeMutation<T>(task: () => Promise<T>): Promise<T> {
  const run = mutationQueue.then(task, task);
  mutationQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function saveManagedGroups(records: Record<string, ManagedGroupRecord>): Promise<void> {
  await chrome.storage.local.set({ [MANAGED_GROUPS_KEY]: records });
}

export async function getManagedGroups(): Promise<Record<string, ManagedGroupRecord>> {
  const stored = await chrome.storage.local.get(MANAGED_GROUPS_KEY);
  const raw = stored[MANAGED_GROUPS_KEY];
  if (raw === null || typeof raw !== 'object') return {};
  return raw as Record<string, ManagedGroupRecord>;
}

export function registerManagedGroup(record: ManagedGroupRecord): Promise<void> {
  return serializeMutation(async () => {
    const records = await getManagedGroups();
    records[String(record.groupId)] = record;
    await saveManagedGroups(records);
  });
}

export function updateManagedGroup(
  groupId: number,
  patch: Partial<ManagedGroupRecord>,
): Promise<void> {
  return serializeMutation(async () => {
    const records = await getManagedGroups();
    const key = String(groupId);
    const record = records[key];
    if (!record) return;
    records[key] = { ...record, ...patch };
    await saveManagedGroups(records);
  });
}

export function removeManagedGroup(groupId: number): Promise<void> {
  return serializeMutation(async () => {
    const records = await getManagedGroups();
    const key = String(groupId);
    if (!(key in records)) return;
    delete records[key];
    await saveManagedGroups(records);
  });
}

export function clearManagedGroupsForWindow(windowId: number): Promise<void> {
  return serializeMutation(async () => {
    const records = await getManagedGroups();
    let changed = false;
    for (const [key, record] of Object.entries(records)) {
      if (record.windowId === windowId) {
        delete records[key];
        changed = true;
      }
    }
    if (changed) await saveManagedGroups(records);
  });
}

export async function isManagedGroup(groupId: number): Promise<boolean> {
  const records = await getManagedGroups();
  return Object.prototype.hasOwnProperty.call(records, String(groupId));
}

export function reconcileManagedGroups(
  windowId: number,
  liveGroupIds: number[],
): Promise<Record<string, ManagedGroupRecord>> {
  return serializeMutation(async () => {
    const records = await getManagedGroups();
    const live = new Set(liveGroupIds);
    let changed = false;
    for (const [key, record] of Object.entries(records)) {
      if (record.windowId === windowId && !live.has(record.groupId)) {
        delete records[key];
        changed = true;
      }
    }
    if (changed) await saveManagedGroups(records);
    return records;
  });
}
