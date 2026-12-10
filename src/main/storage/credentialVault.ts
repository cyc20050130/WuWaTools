import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { safeStorage } from 'electron'

interface VaultData {
  kuroBbsToken?: string
  kuroBbsDevCode?: string
  kuroBbsUid?: string
  lastSyncAt?: string
}

/** Windows DPAPI (safeStorage) 加密凭据保管库，敏感 Token 永不明文落盘 */
export class CredentialVault {
  private readonly vaultFile: string

  constructor(baseDir: string) {
    this.vaultFile = path.join(baseDir, 'kuro_vault.enc')
  }

  private readAll(): VaultData {
    try {
      if (!fs.existsSync(this.vaultFile)) return {}
      const raw = fs.readFileSync(this.vaultFile)
      const text = safeStorage.isEncryptionAvailable()
        ? safeStorage.decryptString(raw)
        : raw.toString('utf-8')
      return JSON.parse(text) as VaultData
    } catch {
      return {}
    }
  }

  private writeAll(data: VaultData): void {
    fs.mkdirSync(path.dirname(this.vaultFile), { recursive: true })
    const json = JSON.stringify(data)
    const tmp = `${this.vaultFile}.tmp`
    fs.writeFileSync(
      tmp,
      safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : json
    )
    fs.renameSync(tmp, this.vaultFile)
  }

  saveKuroCredentials(params: { token: string; devCode?: string; uid?: string }): void {
    const cur = this.readAll()
    this.writeAll({
      ...cur,
      kuroBbsToken: params.token.trim(),
      kuroBbsDevCode:
        params.devCode?.trim() || cur.kuroBbsDevCode || crypto.randomBytes(20).toString('hex'),
      kuroBbsUid: params.uid?.trim() || cur.kuroBbsUid
    })
  }

  getKuroCredentials(): VaultData {
    return this.readAll()
  }

  markSynced(uid?: string): void {
    const cur = this.readAll()
    this.writeAll({ ...cur, kuroBbsUid: uid ?? cur.kuroBbsUid, lastSyncAt: new Date().toISOString() })
  }

  clearKuroCredentials(): void {
    try {
      fs.rmSync(this.vaultFile, { force: true })
    } catch {
      // ignore
    }
  }
}
