import { safeStorage } from 'electron'

const PREFIX = 'enc:v1:'

/** 密钥无法加密或解密时抛出，调用方必须原样保留已有密文 */
export class SecretError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SecretError'
  }
}

export const secrets = {
  available(): boolean {
    return safeStorage.isEncryptionAvailable()
  },

  encrypt(plain: string): string {
    if (!plain) return ''
    // 加密不可用时拒绝保存：静默降级会把密钥以可逆 base64 写进磁盘
    if (!this.available()) {
      throw new SecretError('系统加密不可用，已拒绝保存密钥，请勿在当前环境存放 API Key')
    }
    return PREFIX + safeStorage.encryptString(plain).toString('base64')
  },

  decrypt(cipher: string): string {
    if (!cipher) return ''
    if (!cipher.startsWith(PREFIX)) return cipher
    const body = cipher.slice(PREFIX.length)
    // 兼容历史降级数据：旧版本在加密不可用时写过明文 base64
    if (body.startsWith('plain:')) {
      return Buffer.from(body.slice('plain:'.length), 'base64').toString('utf-8')
    }
    try {
      return safeStorage.decryptString(Buffer.from(body, 'base64'))
    } catch {
      // 静默返回空串会让调用方把空值写回，覆盖仍然完好的密文
      throw new SecretError('密钥解密失败，密文已原样保留，未做任何修改')
    }
  }
}
