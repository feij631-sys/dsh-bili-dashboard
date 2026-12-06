/**
 * Breeze TTS：逐句合成音频，带重试。
 *
 * 接口与 `@eslaykey/dsh-breeze-tts` 插件一致：
 *   POST https://api.breeze.blue/v1/text-to-speech/{voiceId}?output_format=wav_24000&delivery=sync
 *   头：xi-api-key
 *   体：{ text, model_id, language_code, instructions }
 *
 * 配置从 `~/.dsh/breeze.json` 读（与那个插件共用一份），本插件不写凭据、不做缓存。
 * @module dsh-nighttalk/lib/tts
 */

import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const API = 'https://api.breeze.blue/v1'
const DEFAULT_VOICE = 'voc_egwuyx9rckef'
const FORMAT = 'wav_24000'

/** Per-request timeout: a stalled TTS call must not hang the whole build. */
const REQUEST_TIMEOUT_MS = 45000

const TONE_INSTRUCTIONS = {
  normal: '像平时聊天一样自然地说话，语速适中，不要播音腔。',
  warm: '语气温和亲切，语速稍慢，句尾柔和。',
  formal: '语气正式清晰，吐字清楚，节奏平稳。',
  lively: '语气轻快有活力，语速稍快，句尾上扬。',
}

/**
 * Load Breeze settings.
 * @returns {Promise<{ apiKey: string, voiceId: string, moodId: string, modelId: string, languageCode: string, path: string }>} config.
 */
export async function loadBreeze() {
  const file = join(process.env.USERPROFILE || process.env.HOME || homedir(), '.dsh', 'breeze.json')
  try {
    const raw = JSON.parse(await readFile(file, 'utf8'))
    if (!raw.apiKey) throw new Error('breeze.json 里没有 apiKey')
    return {
      apiKey: raw.apiKey,
      voiceId: raw.voiceId || DEFAULT_VOICE,
      moodId: raw.moodId || 'lively',
      modelId: raw.modelId || 'breeze-tts-2',
      languageCode: raw.languageCode || 'zh',
      path: file,
    }
  } catch (error) {
    throw new Error(`读不到 TTS 配置（${file}）：${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * Synthesize one line.
 * @param {object} cfg - Breeze config.
 * @param {string} text - line text.
 * @param {AbortSignal} [signal] - abort signal.
 * @returns {Promise<Buffer>} audio bytes (wav).
 */
async function synthOnce(cfg, text, signal) {
  const url = `${API}/text-to-speech/${encodeURIComponent(cfg.voiceId)}?output_format=${FORMAT}&delivery=sync`
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'xi-api-key': cfg.apiKey, 'content-type': 'application/json', accept: 'audio/*' },
    body: JSON.stringify({
      text,
      model_id: cfg.modelId,
      language_code: cfg.languageCode,
      instructions: TONE_INSTRUCTIONS[cfg.moodId] || TONE_INSTRUCTIONS.normal,
    }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`TTS HTTP ${response.status} ${detail.slice(0, 140)}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.length < 2000) throw new Error(`TTS 返回音频过小（${buffer.length} B）`)
  return buffer
}

/**
 * Synthesize with bounded retries.
 * @param {object} cfg - Breeze config.
 * @param {string} text - line.
 * @param {object} [options] - options.
 * @param {number} [options.attempts] - max attempts.
 * @param {AbortSignal} [options.signal] - abort.
 * @returns {Promise<Buffer>} audio bytes.
 */
export async function synthesize(cfg, text, { attempts = 3, signal } = {}) {
  let lastError
  for (let i = 1; i <= attempts; i += 1) {
    try {
      return await synthOnce(cfg, text, signal)
    } catch (error) {
      lastError = error
      if (signal?.aborted) throw error
      await new Promise(resolve => setTimeout(resolve, 700 * i))
    }
  }
  throw new Error(`TTS 连续失败 ${attempts} 次：${lastError instanceof Error ? lastError.message : String(lastError)}`)
}

/** Audio format extension for the requested output. */
export const AUDIO_EXT = 'wav'
