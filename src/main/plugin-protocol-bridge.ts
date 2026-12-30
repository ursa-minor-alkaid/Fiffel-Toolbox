/**
 * 插件自定义协议桥接：protocol.handle 留在主进程，按宿主校验过的 scheme → 插件映射转发。
 * 请求整块序列化为 { scheme, url, method, headers, body } 交给插件子进程，
 * 子进程响应再重建为 Web Response；首版不支持流式正文与重定向。
 * 子进程崩溃或超时统一返回失败响应，避免渲染层悬挂。
 */
import { protocol } from 'electron'
import { toRpcError } from '../shared/plugin-rpc'
import { t } from './i18n'
import type { ProtocolRequestPayload, ProtocolResponsePayload } from './plugin-process'

export type ProtocolDispatcher = (
  payload: ProtocolRequestPayload
) => Promise<ProtocolResponsePayload>

function failureResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store'
    }
  })
}

async function serializeRequest(
  scheme: string,
  request: Request
): Promise<ProtocolRequestPayload> {
  const headers: [string, string][] = [...request.headers.entries()]
  let body: Uint8Array | null = null
  if (request.body) {
    const buffer = await request.arrayBuffer()
    body = new Uint8Array(buffer)
  }
  return {
    scheme,
    url: request.url,
    method: request.method,
    headers,
    body
  }
}

function toResponse(payload: ProtocolResponsePayload): Response {
  const status =
    Number.isInteger(payload.status) && payload.status >= 200 && payload.status <= 599
      ? payload.status
      : 502
  const headers = new Headers()
  if (Array.isArray(payload.headers)) {
    for (const pair of payload.headers) {
      if (!Array.isArray(pair) || pair.length !== 2) continue
      const [key, value] = pair
      if (typeof key !== 'string' || typeof value !== 'string') continue
      try {
        headers.append(key, value)
      } catch {
        /* 非法响应头忽略 */
      }
    }
  }
  let body: Uint8Array<ArrayBuffer> | null = null
  const raw: unknown = payload.body
  if (raw instanceof Uint8Array && raw.byteLength > 0) {
    const copy = new Uint8Array(raw.byteLength)
    copy.set(raw)
    body = copy
  } else if (raw instanceof ArrayBuffer && raw.byteLength > 0) {
    const copy = new Uint8Array(raw.byteLength)
    copy.set(new Uint8Array(raw))
    body = copy
  }
  // 204 / 205 / 304 不允许携带响应体
  if (status === 204 || status === 205 || status === 304) body = null
  return new Response(body, {
    status,
    statusText: typeof payload.statusText === 'string' ? payload.statusText : '',
    headers
  })
}

export function createPluginProtocolHandler(
  scheme: string,
  dispatch: ProtocolDispatcher
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    let payload: ProtocolRequestPayload
    try {
      payload = await serializeRequest(scheme, request)
    } catch (err) {
      return failureResponse(
        500,
        t('error.protocolReadRequestFailed', { reason: toRpcError(err).message })
      )
    }
    try {
      const response = await dispatch(payload)
      try {
        return toResponse(response)
      } catch (err) {
        return failureResponse(
          502,
          t('error.protocolInvalidResponse', { reason: toRpcError(err).message })
        )
      }
    } catch (err) {
      return failureResponse(
        502,
        t('error.protocolRequestFailed', { reason: toRpcError(err).message })
      )
    }
  }
}

/** 必须在 app ready 之后调用 */
export function attachPluginProtocolScheme(scheme: string, dispatch: ProtocolDispatcher): void {
  protocol.handle(scheme, createPluginProtocolHandler(scheme, dispatch))
}

export function detachPluginProtocolScheme(scheme: string): void {
  protocol.unhandle(scheme)
}
