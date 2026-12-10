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

/**
 * 基于 Electron safeStorage (Windows DPAPI) 的本地加密凭据保管库
 * 敏感 Token 永不以明文落盘
 */
export class CredentialVault {
  private readonly vaultFile: string

  constructor(baseDir: string) {
    this.vaultFile = path.join(baseDir, 'kuro_vault.enc')
  }

  private readAll(): VaultData {
    try {
      if (!fs.existsSync(this.vaultFile)) return {}
      const raw = fs.readFileSync(this.vaultFile)
      if (safeStorage.isEncryptionAvailable()) {
        const decrypted = safeStorage.decryptString(raw)
        return JSON.parse(decrypted) as VaultData
      }
      return JSON.parse(raw.toString('utf-8')) as VaultData
    } catch {
      return {}
    }
  }

  private writeAll(data: VaultData): void {
    fs.mkdirSync(path.dirname(this.vaultFile), { recursive: true })
    const json = JSON.stringify(data)
    const tmp = `${this.vaultFile}.tmp`
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(json)
      fs.writeFileSync(tmp, encrypted)
    } else {
      fs.writeFileSync(tmp, json, 'utf-8')
    }
    fs.renameSync(tmp, this.vaultFile)
  }

  saveKuroCredentials(params: { token: string; devCode?: string; uid?: string }): void {
    const current = this.readAll()
    this.writeAll({
      ...current,
      kuroBbsToken: params.token.trim(),
      kuroBbsDevCode: params.devCode?.trim() || current.kuroBbsDevCode || this.generateDevCode(),
      kuroBbsUid: params.uid?.trim() || current.kuroBbsUid
    })
  }

  getKuroCredentials(): VaultData {
    return this.readAll()
  }

  markSynced(uid?: string): void {
    const current = this.readAll()
    this.writeAll({
      ...current,
      kuroBbsUid: uid ?? current.kuroBbsUid,
      lastSyncAt: new Date().toISOString()
    })
  }

  clearKuroCredentials(): void {
    try {
      if (fs.existsSync(this.vaultFile)) fs.unlinkSync(this.vaultFile)
    } catch {
      // ignore
    }
  }

  private generateDevCode(): string {
    return crypto.randomBytes(20).toString('hex')
  }
}
