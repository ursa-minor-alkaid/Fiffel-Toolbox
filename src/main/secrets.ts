import { safeStorage } from 'electron'

const PREFIX = 'enc:v1:'

/** 密钥无法加密或解密时抛出，调用方必须原样保留已有密文 */
export class SecretError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SecretError'
  }
}

export interface Secrets {
  available(): boolean
  encrypt(plain: string): string
  decrypt(cipher: string): string
}

/**
 * 按插件隔离的密钥能力：新密文格式为 enc:v1:<pluginId>:<base64>。
 * 无插件前缀的旧密文（enc:v1:<base64>，含 plain: 降级数据）仍允许解密以兼容既有数据；
 * 其它插件前缀的密文直接拒绝，不暴露任何解密结果。
 */
export function createSecrets(pluginId: string): Secrets {
  const pluginPrefix = `${pluginId}:`

  return {
    available(): boolean {
      return safeStorage.isEncryptionAvailable()
    },

    encrypt(plain: string): string {
      if (!plain) return ''
      // 加密不可用时拒绝保存：静默降级会把密钥以可逆 base64 写进磁盘
      if (!safeStorage.isEncryptionAvailable()) {
        throw new SecretError('系统加密不可用，已拒绝保存密钥，请勿在当前环境存放 API Key')
      }
      return PREFIX + pluginPrefix + safeStorage.encryptString(plain).toString('base64')
    },

    decrypt(cipher: string): string {
      if (!cipher) return ''
      if (!cipher.startsWith(PREFIX)) return cipher
      const rest = cipher.slice(PREFIX.length)

      let body: string
      if (rest.startsWith(pluginPrefix)) {
        body = rest.slice(pluginPrefix.length)
      } else if (rest.startsWith('plain:')) {
        // 兼容历史降级数据：旧版本在加密不可用时写过明文 base64
        return Buffer.from(rest.slice('plain:'.length), 'base64').toString('utf-8')
      } else if (rest.includes(':')) {
        throw new SecretError(`密文属于其它插件，拒绝用插件 ${pluginId} 解密`)
      } else {
        // 兼容无插件前缀的旧密文
        body = rest
      }

      try {
        return safeStorage.decryptString(Buffer.from(body, 'base64'))
      } catch {
        // 静默返回空串会让调用方把空值写回，覆盖仍然完好的密文
        throw new SecretError('密钥解密失败，密文已原样保留，未做任何修改')
      }
    }
  }
}
