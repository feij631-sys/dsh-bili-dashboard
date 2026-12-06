/**
 * 用 ffmpeg 生成「深色底 + 一行白字」的卡片并拼接。
 *
 * 关键经验（2026-12-06 本地实测）：
 *   - 这台机器的 ffmpeg 找不到 fontconfig 默认配置，`drawtext` 会**直接崩**（访问冲突）；
 *   - 只要把 `FONTCONFIG_FILE` 指向一份最小配置（<dir>C:/Windows/Fonts</dir>），就不再崩。
 *   所以本模块总是自带一份 fonts.conf 并注入环境变量。
 * @module dsh-nighttalk/lib/render
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Candidate ffmpeg locations on Windows, plus a bare name for PATH. */
const FFMPEG_CANDIDATES = [
  'C:\\Users\\feiji\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0.2-full_build\\bin\\ffmpeg.exe',
  'ffmpeg',
]

/**
 * Resolve the ffmpeg binary.
 * @returns {string} path or bare command.
 */
export function findFfmpeg() {
  for (const candidate of FFMPEG_CANDIDATES) {
    if (candidate === 'ffmpeg' || existsSync(candidate)) return candidate
  }
  return 'ffmpeg'
}

/**
 * Write a minimal fontconfig file so drawtext works on this machine.
 * @param {string} dir - working directory.
 * @returns {Promise<string>} absolute path of the config.
 */
export async function ensureFontconfig(dir) {
  const file = join(dir, 'fonts.conf')
  const xml = [
    '<?xml version="1.0"?>',
    '<!DOCTYPE fontconfig SYSTEM "fonts.dtd">',
    '<fontconfig>',
    '  <dir>C:/Windows/Fonts</dir>',
    `  <cachedir>${dir.replace(/\\/g, '/')}/fc-cache</cachedir>`,
    '</fontconfig>',
  ].join('\n')
  await writeFile(file, xml, 'utf8')
  return file
}

/**
 * Run a process and collect stdout/stderr.
 * @param {string} command - executable.
 * @param {string[]} args - arguments.
 * @param {object} [options] - options.
 * @param {NodeJS.ProcessEnv} [options.env] - extra env.
 * @param {AbortSignal} [options.signal] - abort signal.
 * @returns {Promise<string>} captured stderr tail.
 */
function run(command, args, { env, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: { ...process.env, ...(env ?? {}) }, signal })
    let err = ''
    child.stderr?.on('data', chunk => { err += chunk.toString() })
    child.on('error', reject)
    child.on('close', code => {
      if (code === 0) resolve(err)
      else reject(new Error(`ffmpeg 退出码 ${code}：${err.split('\n').filter(Boolean).slice(-3).join(' | ')}`))
    })
  })
}

/**
 * Probe a media file duration in seconds.
 * @param {string} ffmpeg - ffmpeg path.
 * @param {string} file - media file.
 * @returns {Promise<number>} duration.
 */
export async function probeDuration(ffmpeg, file) {
  const ffprobe = ffmpeg.replace(/ffmpeg\.exe$/i, 'ffprobe.exe')
  const bin = existsSync(ffprobe) ? ffprobe : ffmpeg
  return new Promise((resolve) => {
    const child = spawn(bin, ['-i', file], {})
    let err = ''
    child.stderr?.on('data', chunk => { err += chunk.toString() })
    child.on('error', () => resolve(0))
    child.on('close', () => {
      const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(err)
      if (!match) return resolve(0)
      resolve(Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]))
    })
  })
}

/**
 * Build one card clip from a line of text and its audio.
 * @param {object} deps - dependencies.
 * @param {string} deps.ffmpeg - ffmpeg path.
 * @param {string} deps.fontconfig - fontconfig file.
 * @param {string} deps.workDir - directory for intermediates.
 * @param {string} deps.audio - mp3 path for this line.
 * @param {string} deps.text - line text.
 * @param {number} deps.index - line index (1-based).
 * @param {number} [deps.width] - canvas width.
 * @param {number} [deps.height] - canvas height.
 * @param {string} [deps.font] - font path.
 * @returns {Promise<string>} path of the produced mp4.
 */
export async function buildCard(deps) {
  const width = deps.width ?? 1080
  const height = deps.height ?? 1920
  const font = deps.font ?? 'C\\:/Windows/Fonts/msyhbd.ttc'
  const out = join(deps.workDir, `card-${String(deps.index).padStart(2, '0')}.mp4`)
  const duration = Math.max(1.2, (await probeDuration(deps.ffmpeg, deps.audio)) + 0.6)
  const textFile = join(deps.workDir, `line-${String(deps.index).padStart(2, '0')}.txt`)
  await writeFile(textFile, deps.text, 'utf8')

  const filter = [
    `drawtext=fontfile='${font}'`,
    `textfile='${textFile.replace(/\\/g, '/').replace(':', '\\:')}'`,
    'fontcolor=white',
    'fontsize=88',
    'line_spacing=18',
    'x=(w-text_w)/2',
    'y=(h-text_h)/2',
    'borderw=3',
    'bordercolor=black@0.75',
  ].join(':')

  await run(deps.ffmpeg, [
    '-y',
    '-f', 'lavfi', '-i', `color=c=0x0B1218:s=${width}x${height}:r=25`,
    '-i', deps.audio,
    '-vf', filter,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '25',
    '-c:a', 'aac', '-b:a', '128k',
    '-shortest', '-t', String(duration),
    out,
  ], { env: { FONTCONFIG_FILE: deps.fontconfig }, signal: deps.signal })
  return out
}

/**
 * Concatenate card clips into one video.
 * @param {object} deps - dependencies.
 * @param {string} deps.ffmpeg - ffmpeg path.
 * @param {string} deps.workDir - working directory.
 * @param {string[]} deps.clips - ordered clip paths.
 * @param {string} deps.out - output file.
 * @param {AbortSignal} [deps.signal] - abort signal.
 * @returns {Promise<void>} resolves when written.
 */
export async function concatClips({ ffmpeg, workDir, clips, out, signal }) {
  const listFile = join(workDir, 'clips.txt')
  await writeFile(listFile, clips.map(clip => `file '${clip.replace(/\\/g, '/')}'`).join('\n'), 'utf8')
  await run(ffmpeg, ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', out], { signal })
}

/**
 * Make a simple cover from the same palette.
 * @param {object} deps - dependencies.
 * @param {string} deps.ffmpeg - ffmpeg path.
 * @param {string} deps.fontconfig - fontconfig file.
 * @param {string} deps.workDir - working directory.
 * @param {string} deps.title - big title.
 * @param {string} deps.subtitle - small subtitle.
 * @param {string} deps.out - output png.
 * @param {AbortSignal} [deps.signal] - abort signal.
 * @returns {Promise<void>} resolves when written.
 */
export async function buildCover({ ffmpeg, fontconfig, workDir, title, subtitle, out, signal }) {
  const titleFile = join(workDir, 'cover-title.txt')
  const subFile = join(workDir, 'cover-sub.txt')
  await writeFile(titleFile, title, 'utf8')
  await writeFile(subFile, subtitle, 'utf8')
  const font = 'C\\:/Windows/Fonts/msyhbd.ttc'
  const filter = [
    `drawtext=fontfile='${font}':textfile='${titleFile.replace(/\\/g, '/').replace(':', '\\:')}':fontcolor=0x7FE0F0:fontsize=132:x=(w-text_w)/2:y=760`,
    `drawtext=fontfile='${font}':textfile='${subFile.replace(/\\/g, '/').replace(':', '\\:')}':fontcolor=white:fontsize=52:x=(w-text_w)/2:y=980`,
  ].join(',')
  await run(ffmpeg, [
    '-y', '-f', 'lavfi', '-i', 'color=c=0x0B1218:s=1080x1920',
    '-vf', filter, '-frames:v', '1', out,
  ], { env: { FONTCONFIG_FILE: fontconfig }, signal })
}

/**
 * Ensure the working directory exists.
 * @param {string} dir - directory.
 * @returns {Promise<void>} resolves when ready.
 */
export async function ensureDir(dir) {
  await mkdir(dir, { recursive: true })
}
