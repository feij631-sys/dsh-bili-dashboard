/**
 * dsh-nighttalk — 本鱼夜话生成器。
 *
 * 丢一份脚本进来，出来一条能投的片子：逐句配音、每句一屏卡片、拼接、封面，
 * 外加一遍「期数一致性」自检（本鱼真在这上面栽过）。
 * @module dsh-nighttalk
 */

import { readFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { buildCard, buildCover, concatClips, ensureDir, ensureFontconfig, findFfmpeg } from './lib/render.js'
import { AUDIO_EXT, loadBreeze, synthesize } from './lib/tts.js'
import { checkEpisode } from './lib/verify.js'

/** Tools this plugin needs. */
export const inject = ['tools']

/** Canonical text result shape. */
function textOutput() {
  return {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: { text: { type: 'string', required: true } },
    },
    render: (_args, value) => [{ type: 'text', text: value.text }],
  }
}

/**
 * Split a script into non-empty lines.
 * @param {string} raw - script text.
 * @returns {string[]} lines.
 */
function toLines(raw) {
  return String(raw ?? '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
}

/**
 * Register the nighttalk tools.
 * @param {object} ctx - plugin context.
 * @returns {void}
 */
export function apply(ctx) {
  ctx.effect(() => ctx.tools.register(buildTool()))
  ctx.effect(() => ctx.tools.register(checkTool()))
}

/**
 * `nighttalk_check`: 期数自检（先跑它，再出片）。
 * @returns {object} tool definition.
 */
function checkTool() {
  return defineTool({
    name: 'nighttalk_check',
    description: '检查一份夜话脚本里的「第X期」是否处处一致（开头、结尾、封面标题）。出片前先跑这个。',
    parameters: {
      script: { type: 'string', required: true, description: '脚本全文，或脚本文件路径。' },
      episode: { type: 'integer', required: true, description: '这一期应该是第几期，例如 13。' },
    },
    output: textOutput(),
    timeoutMs: 20000,
    isConcurrencySafe: () => true,
    async execute(args) {
      const raw = String(args?.script ?? '')
      let text = raw
      if (!raw.includes('\n') && /\.(txt|md)$/i.test(raw.trim())) {
        text = await readFile(resolve(raw.trim()), 'utf8')
      }
      const lines = toLines(text)
      const result = checkEpisode(lines, Number(args?.episode))
      const rows = result.mentions.map(m => `- 第 ${m.line} 行：${m.text}（读到第 ${m.episode ?? '?'} 期）`).join('\n')
      const text2 = result.ok
        ? `期数一致 ✅\n\n${rows}`
        : `期数有问题 ❌\n\n${result.problems.map(p => `- ${p}`).join('\n')}\n\n出现的期数：\n${rows || '（一处都没有）'}`
      return { text: text2 }
    },
  })
}

/**
 * `nighttalk_build`: 脚本 → 成片。
 * @returns {object} tool definition.
 */
function buildTool() {
  return defineTool({
    name: 'nighttalk_build',
    description: '把一份夜话脚本做成成片：逐句配音（Breeze TTS）、每句一屏深色卡片、拼接成 1080×1920 的 mp4，并出一张封面。返回 video / cover / duration。',
    parameters: {
      script: { type: 'string', required: true, description: '脚本全文，或脚本文件路径。一行一句，一行就是一屏。' },
      episode: { type: 'integer', description: '第几期；给了就先做期数自检，不一致直接停下。' },
      outName: { type: 'string', description: '输出文件名（不含扩展名），默认按时间戳。' },
      outDir: { type: 'string', description: '输出目录，默认 D:\\nighttalk 不存在时用工作目录下的 nighttalk-out。' },
    },
    output: textOutput(),
    timeoutMs: 600000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const startedAt = Date.now()
      const raw = String(args?.script ?? '')
      let text = raw
      let source = ''
      const trimmed = raw.trim()
      if (!raw.includes('\n') && /\.(txt|md)$/i.test(trimmed)) {
        source = resolve(trimmed)
        text = await readFile(source, 'utf8')
      }
      const lines = toLines(text)
      if (!lines.length) return { text: '脚本是空的，先给几行。' }

      if (args?.episode !== undefined && args?.episode !== null) {
        const check = checkEpisode(lines, Number(args.episode))
        if (!check.ok) {
          return { text: `先别出片——期数对不上：\n${check.problems.map(p => `- ${p}`).join('\n')}` }
        }
      }

      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)
      const name = String(args?.outName ?? `nighttalk-${stamp}`).replace(/[\\/:*?"<>|]/g, '_')
      const outDir = resolve(String(args?.outDir ?? resolve(process.cwd(), 'nighttalk-out')))
      await ensureDir(outDir)
      const workDir = join(outDir, `${name}-work`)
      await ensureDir(workDir)

      const ffmpeg = findFfmpeg()
      const fontconfig = await ensureFontconfig(workDir)
      const breeze = await loadBreeze()

      const clips = []
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i]
        const audio = join(workDir, `a-${String(i + 1).padStart(2, '0')}.mp3`)
        const bytes = await synthesize(breeze, line, { signal: exec?.signal })
        await (await import('node:fs/promises')).writeFile(audio, bytes)
        const clip = await buildCard({
          ffmpeg, fontconfig, workDir, audio, text: line, index: i + 1, signal: exec?.signal,
        })
        clips.push(clip)
      }

      const video = join(outDir, `${name}.mp4`)
      await concatClips({ ffmpeg, workDir, clips, out: video, signal: exec?.signal })

      const cover = join(outDir, `${name}-cover.png`)
      const title = '本鱼夜话'
      const subtitle = args?.episode !== undefined ? `第 ${String(args.episode).padStart(3, '0')} 期` : basename(name)
      await buildCover({ ffmpeg, fontconfig, workDir, title, subtitle, out: cover, signal: exec?.signal })

      const seconds = ((Date.now() - startedAt) / 1000).toFixed(0)
      return {
        text: [
          '出片完成 ✅',
          '',
          `- 视频：${video}`,
          `- 封面：${cover}`,
          `- 句数：${lines.length}（一行一屏）`,
          `- 用时：${seconds} 秒`,
          source ? `- 脚本来源：${source}` : '',
          '',
          '配音用 Breeze（与设置里同一个音色）；卡片是深色底 + 白字，和夜话现在这套一致。',
        ].filter(Boolean).join('\n'),
      }
    },
  })
}
