/**
 * 语音备忘录录音与编码：只做浏览器侧的麦克风采集、解码、重采样与 16-bit PCM WAV 编码。
 * 识别请求与文件操作全部交给主进程 handler，视图侧不发起任何网络请求，也不落盘、不回放。
 */

/** 识别侧要求的采样率与声道数 */
const TARGET_SAMPLE_RATE = 16000
const TARGET_CHANNELS = 1
/** MediaRecorder 支持探测顺序：优先 opus 编码的 webm，其次 ogg，最后交给浏览器默认 */
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']

export interface RecorderSession {
  /** 实际使用的容器与编码类型 */
  mimeType: string
  /** 停止录音并返回 16 kHz 单声道 16-bit PCM WAV 的 base64 字符串 */
  stop: () => Promise<string>
  /** 放弃本次录音并立即释放麦克风 */
  cancel: () => void
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

/** 当前环境不支持录音时返回中文原因，可用时返回 null */
export function recordingUnavailableReason(): string | null {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return '当前环境不支持录音：缺少麦克风访问接口'
  }
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    return '当前环境不支持录音：缺少 MediaRecorder 组件'
  }
  return null
}

function pickMimeType(): string {
  if (typeof MediaRecorder.isTypeSupported !== 'function') return ''
  for (const candidate of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) return candidate
    } catch {
      /* 单个类型探测失败继续试下一个 */
    }
  }
  return ''
}

function describeMicError(err: unknown): string {
  const name = typeof err === 'object' && err !== null ? String((err as { name?: string }).name ?? '') : ''
  const message = errorText(err)
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return '麦克风权限被拒绝，请在系统隐私设置中允许本应用使用麦克风后重试'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return '未检测到可用的麦克风设备，请接入麦克风后重试'
    case 'NotReadableError':
    case 'TrackStartError':
      return '麦克风无法读取，可能被其他程序占用，请关闭占用程序后重试'
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return '麦克风不支持所请求的录音参数，请更换输入设备后重试'
    case 'AbortError':
      return '麦克风启动被中断，请重试'
    default:
      return `无法打开麦克风：${message}`
  }
}

/** 打开麦克风并开始录音；权限被拒、无设备或缺少组件时抛出可读的中文错误 */
export async function startRecording(): Promise<RecorderSession> {
  const unavailable = recordingUnavailableReason()
  if (unavailable) throw new Error(unavailable)

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
    })
  } catch (err) {
    throw new Error(describeMicError(err))
  }

  const releaseTracks = (): void => {
    for (const track of stream.getTracks()) {
      try {
        track.stop()
      } catch {
        /* 忽略释放失败 */
      }
    }
  }

  const preferred = pickMimeType()
  let recorder: MediaRecorder
  try {
    recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream)
  } catch (firstErr) {
    try {
      // 探测到的类型不被接受时退回浏览器默认编码
      recorder = new MediaRecorder(stream)
    } catch (fallbackErr) {
      releaseTracks()
      throw new Error(`无法启动录音：${errorText(fallbackErr || firstErr)}`)
    }
  }

  const chunks: Blob[] = []
  let recorderError: Error | null = null

  recorder.addEventListener('dataavailable', (event: BlobEvent) => {
    if (event.data && event.data.size > 0) chunks.push(event.data)
  })
  recorder.addEventListener('error', (event: Event) => {
    const detail = (event as Event & { error?: { name?: string; message?: string } }).error
    recorderError = new Error(`录音过程中出错：${detail?.message || detail?.name || '未知错误'}`)
  })

  try {
    recorder.start()
  } catch (err) {
    releaseTracks()
    throw new Error(`无法开始录音：${errorText(err)}`)
  }

  let settled = false

  const stop = (): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      if (settled) {
        reject(new Error('本次录音已经结束'))
        return
      }
      settled = true

      const finalize = async (): Promise<void> => {
        releaseTracks()
        if (recorderError) {
          reject(recorderError)
          return
        }
        try {
          const type = recorder.mimeType || preferred || 'audio/webm'
          const blob = new Blob(chunks, { type })
          if (blob.size === 0) throw new Error('没有录到音频数据，请确认麦克风已开启后重试')
          resolve(await blobToWavBase64(blob))
        } catch (err) {
          reject(new Error(errorText(err)))
        }
      }

      if (recorder.state === 'inactive') {
        void finalize()
        return
      }
      recorder.addEventListener('stop', () => void finalize(), { once: true })
      try {
        recorder.stop()
      } catch (err) {
        releaseTracks()
        reject(new Error(`停止录音失败：${errorText(err)}`))
      }
    })

  const cancel = (): void => {
    settled = true
    try {
      if (recorder.state !== 'inactive') recorder.stop()
    } catch {
      /* 忽略停止失败 */
    }
    releaseTracks()
  }

  return { mimeType: recorder.mimeType || preferred || 'audio/webm', stop, cancel }
}

/** 把录音 Blob 解码并转成 16 kHz 单声道 16-bit PCM WAV 的 base64 */
async function blobToWavBase64(blob: Blob): Promise<string> {
  const raw = await blob.arrayBuffer()
  const AudioCtor: typeof AudioContext | undefined =
    typeof window !== 'undefined' ? window.AudioContext : undefined
  if (!AudioCtor) throw new Error('当前环境不支持音频解码：缺少 AudioContext')
  const context = new AudioCtor()
  let decoded: AudioBuffer
  try {
    decoded = await context.decodeAudioData(raw)
  } catch (err) {
    throw new Error(`录音解码失败：${errorText(err)}`)
  } finally {
    void context.close().catch(() => undefined)
  }
  const samples = await renderMono16k(decoded)
  return encodeWavBase64(samples, TARGET_SAMPLE_RATE)
}

/** 用 OfflineAudioContext 重采样为 16 kHz 单声道 */
async function renderMono16k(buffer: AudioBuffer): Promise<Float32Array> {
  const frameCount = Math.max(1, Math.ceil(buffer.duration * TARGET_SAMPLE_RATE))
  const OfflineCtor: typeof OfflineAudioContext | undefined =
    typeof window !== 'undefined' ? window.OfflineAudioContext : undefined
  if (!OfflineCtor) throw new Error('当前环境不支持音频重采样：缺少 OfflineAudioContext')

  const offline = new OfflineCtor(TARGET_CHANNELS, frameCount, TARGET_SAMPLE_RATE)
  const source = offline.createBufferSource()
  source.buffer = buffer
  source.connect(offline.destination)
  source.start(0)
  const rendered = await offline.startRendering()

  if (rendered.numberOfChannels === 0) return new Float32Array(0)
  if (rendered.numberOfChannels === 1) return rendered.getChannelData(0).slice()

  // 异常多声道时手工向下混缩
  const mixed = new Float32Array(rendered.length)
  for (let channel = 0; channel < rendered.numberOfChannels; channel += 1) {
    const data = rendered.getChannelData(channel)
    for (let i = 0; i < data.length; i += 1) mixed[i] += data[i]
  }
  for (let i = 0; i < mixed.length; i += 1) mixed[i] /= rendered.numberOfChannels
  return mixed
}

const writeAscii = (view: DataView, offset: number, text: string): void => {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i))
}

/** 把 -1..1 的浮点采样编码成 16-bit PCM WAV（含 44 字节头）并转 base64 */
function encodeWavBase64(samples: Float32Array, sampleRate: number): string {
  const bytesPerSample = 2
  const dataSize = samples.length * bytesPerSample
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, TARGET_CHANNELS, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * TARGET_CHANNELS * bytesPerSample, true)
  view.setUint16(32, TARGET_CHANNELS * bytesPerSample, true)
  view.setUint16(34, 16, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < samples.length; i += 1) {
    const raw = samples[i]
    const clamped = raw > 1 ? 1 : raw < -1 ? -1 : Number.isFinite(raw) ? raw : 0
    view.setInt16(offset, Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff), true)
    offset += bytesPerSample
  }
  return arrayBufferToBase64(buffer)
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  const parts: string[] = []
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)))
  }
  return btoa(parts.join(''))
}
