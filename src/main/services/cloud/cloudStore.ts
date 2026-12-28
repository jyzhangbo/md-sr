import { app, safeStorage } from 'electron'
import { randomUUID } from 'crypto'
import { promises as fs } from 'fs'
import path from 'path'
import type {
  CloudProfileInput,
  CloudProfilePublic,
  CloudProfilesState
} from '@shared/types'
import { normalizeRemoteBasePath } from './cloudUtils'
import type { ResolvedCloudProfile } from './providers/types'

interface StoredCloudProfile extends Omit<CloudProfilePublic, 'hasSecret'> {
  secretEnc?: string
  secretEncrypted?: boolean
}

interface StoredCloudState {
  profiles: StoredCloudProfile[]
  activeProfileId: string | null
}

function getStorePath(): string {
  return path.join(app.getPath('userData'), 'cloud-profiles.json')
}

function encryptSecret(plain: string): { secretEnc: string; secretEncrypted: boolean } {
  if (safeStorage.isEncryptionAvailable()) {
    return {
      secretEnc: safeStorage.encryptString(plain).toString('base64'),
      secretEncrypted: true
    }
  }
  return {
    secretEnc: Buffer.from(plain, 'utf-8').toString('base64'),
    secretEncrypted: false
  }
}

function decryptSecret(record: StoredCloudProfile): string {
  if (!record.secretEnc) return ''
  try {
    const raw = Buffer.from(record.secretEnc, 'base64')
    if (record.secretEncrypted && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(raw)
    }
    return raw.toString('utf-8')
  } catch {
    return ''
  }
}

function toPublicProfile(record: StoredCloudProfile): CloudProfilePublic {
  const { secretEnc, secretEncrypted: _enc, ...rest } = record
  return {
    ...rest,
    hasSecret: Boolean(secretEnc)
  }
}

async function readStore(): Promise<StoredCloudState> {
  try {
    const raw = await fs.readFile(getStorePath(), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<StoredCloudState>
    return {
      profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
      activeProfileId:
        typeof parsed.activeProfileId === 'string' ? parsed.activeProfileId : null
    }
  } catch {
    return { profiles: [], activeProfileId: null }
  }
}

async function writeStore(state: StoredCloudState): Promise<void> {
  const filePath = getStorePath()
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, JSON.stringify(state, null, 2), 'utf-8')
}

function toPublicState(state: StoredCloudState): CloudProfilesState {
  const activeExists = state.activeProfileId
    ? state.profiles.some((p) => p.id === state.activeProfileId)
    : false
  return {
    profiles: state.profiles.map(toPublicProfile),
    activeProfileId: activeExists
      ? state.activeProfileId
      : state.profiles[0]?.id ?? null
  }
}

export async function getCloudProfilesState(): Promise<CloudProfilesState> {
  const state = await readStore()
  return toPublicState(state)
}

export async function saveCloudProfile(input: CloudProfileInput): Promise<CloudProfilesState> {
  const state = await readStore()
  const now = Date.now()
  const trimmedName = (input.name || '').trim() || '云同步账号'
  const normalizedPath = normalizeRemoteBasePath(input.remotePath)

  const existingIdx = input.id ? state.profiles.findIndex((p) => p.id === input.id) : -1

  if (existingIdx >= 0) {
    const existing = state.profiles[existingIdx]
    const hasNewSecret = typeof input.secret === 'string' && input.secret.length > 0
    const secretPatch = hasNewSecret
      ? encryptSecret(input.secret!)
      : {
          secretEnc: existing.secretEnc,
          secretEncrypted: existing.secretEncrypted
        }

    state.profiles[existingIdx] = {
      ...existing,
      name: trimmedName,
      provider: input.provider,
      webdavUrl: input.webdavUrl?.trim() || undefined,
      username: input.username?.trim() || undefined,
      owner: input.owner?.trim() || undefined,
      repo: input.repo?.trim() || undefined,
      branch: input.branch?.trim() || undefined,
      remotePath: normalizedPath,
      accountLabel: input.accountLabel?.trim() || existing.accountLabel,
      ...secretPatch,
      updatedAt: now
    }
  } else {
    const id = randomUUID()
    const secretPatch =
      typeof input.secret === 'string' && input.secret.length > 0
        ? encryptSecret(input.secret)
        : {}

    const created: StoredCloudProfile = {
      id,
      name: trimmedName,
      provider: input.provider,
      webdavUrl: input.webdavUrl?.trim() || undefined,
      username: input.username?.trim() || undefined,
      owner: input.owner?.trim() || undefined,
      repo: input.repo?.trim() || undefined,
      branch: input.branch?.trim() || undefined,
      remotePath: normalizedPath,
      accountLabel: input.accountLabel?.trim() || undefined,
      ...secretPatch,
      createdAt: now,
      updatedAt: now
    }
    state.profiles.push(created)
    if (!state.activeProfileId) {
      state.activeProfileId = id
    }
  }

  await writeStore(state)
  return toPublicState(state)
}

export async function deleteCloudProfile(profileId: string): Promise<CloudProfilesState> {
  const state = await readStore()
  state.profiles = state.profiles.filter((p) => p.id !== profileId)
  if (state.activeProfileId === profileId) {
    state.activeProfileId = state.profiles[0]?.id ?? null
  }
  await writeStore(state)
  return toPublicState(state)
}

export async function setActiveCloudProfile(
  profileId: string | null
): Promise<CloudProfilesState> {
  const state = await readStore()
  if (profileId === null || state.profiles.some((p) => p.id === profileId)) {
    state.activeProfileId = profileId
  }
  await writeStore(state)
  return toPublicState(state)
}

export async function getResolvedCloudProfile(
  profileId: string
): Promise<ResolvedCloudProfile> {
  const state = await readStore()
  const record = state.profiles.find((p) => p.id === profileId)
  if (!record) {
    throw new Error('未找到指定的云同步账号配置')
  }
  const secret = decryptSecret(record)
  return {
    ...toPublicProfile(record),
    secret
  }
}

export async function resolveProfileSecret(
  providedToken: string,
  profileId?: string
): Promise<string> {
  if (providedToken && providedToken.trim().length > 0) {
    return providedToken.trim()
  }
  if (profileId) {
    const resolved = await getResolvedCloudProfile(profileId)
    return resolved.secret
  }
  return ''
}
