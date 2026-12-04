/**
 * B 站创作中心数据读取。
 *
 * 只读两类接口：
 *   - /x/web/index/stat   账号总览（总播放、总粉丝、昨日增量…）
 *   - /x/web/archives     稿件列表（含每条 stat）
 *
 * 凭据从 `~/.bili-ai/credentials.json` 读（与 bili-cli 共用同一份登录态），
 * 插件本身不保存、不上传任何凭据。
 * @module dsh-bili-dashboard/lib/bili
 */

import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MEMBER = 'https://member.bilibili.com'

/**
 * Home directory of the current user.
 * @returns {string} absolute path.
 */
function home() {
  return process.env.USERPROFILE || process.env.HOME || homedir()
}

/**
 * Candidate credential files, in priority order.
 * @returns {string[]} absolute paths.
 */
export function credentialPaths() {
  return [
    join(home(), '.bili-ai', 'credentials.json'),
    join(home(), '.dsh', 'bili-duty', 'bili_credential.json'),
  ]
}

/**
 * Load B站 cookies from the first readable credential file.
 * @returns {Promise<{ cookie: string, source: string }>} cookie header and the file used.
 */
export async function loadCredential() {
  const tried = []
  for (const file of credentialPaths()) {
    try {
      const raw = JSON.parse(await readFile(file, 'utf8'))
      const sess = raw.sessdata || raw.SESSDATA
      const jct = raw.bili_jct || raw.biliJct || ''
      const buvid = raw.buvid3 || raw.buvid || ''
      if (!sess) { tried.push(`${file}: 缺少 sessdata`); continue }
      const parts = [`SESSDATA=${sess}`]
      if (jct) parts.push(`bili_jct=${jct}`)
      if (buvid) parts.push(`buvid3=${buvid}`)
      return { cookie: parts.join('; '), source: file }
    } catch (error) {
      tried.push(`${file}: ${error.code ?? error.message}`)
    }
  }
  throw new Error(`找不到可用的 B站 凭据。试过：${tried.join('；')}。请先登录 bili-cli（或用 bili-cli 扫码登录一次）。`)
}

/**
 * GET a member API and unwrap the `{code,data}` envelope.
 * @param {string} pathname - path with query string.
 * @param {string} cookie - cookie header.
 * @param {AbortSignal} [signal] - abort signal.
 * @returns {Promise<any>} the `data` field.
 */
async function getJSON(pathname, cookie, signal) {
  const response = await fetch(MEMBER + pathname, {
    headers: { 'user-agent': UA, referer: `${MEMBER}/`, cookie, accept: 'application/json' },
    signal,
  })
  if (!response.ok) throw new Error(`B站接口 HTTP ${response.status}（${pathname}）`)
  const payload = await response.json().catch(() => null)
  if (!payload || typeof payload.code !== 'number') throw new Error(`B站接口返回无法解析（${pathname}）`)
  if (payload.code !== 0) throw new Error(`B站接口返回 code=${payload.code} ${payload.message ?? ''}（${pathname}）`)
  return payload.data
}

/**
 * 账号总览。
 * @param {string} cookie - cookie header.
 * @param {AbortSignal} [signal] - abort signal.
 * @returns {Promise<object>} raw stat object.
 */
export function fetchOverview(cookie, signal) {
  return getJSON('/x/web/index/stat', cookie, signal)
}

/**
 * 稿件列表（已发布 + 审核中）。
 * @param {string} cookie - cookie header.
 * @param {number} page - 1-based page.
 * @param {number} size - page size (max 50).
 * @param {AbortSignal} [signal] - abort signal.
 * @returns {Promise<object[]>} 归一化后的稿件数组。
 */
export async function fetchVideos(cookie, page = 1, size = 20, signal) {
  const data = await getJSON(
    `/x/web/archives?pn=${page}&ps=${size}&status=is_pubing,is_pubed&coop=1&interactive=1`,
    cookie,
    signal,
  )
  const list = data?.arc_audits ?? []
  return list.map(normalizeArchive)
}

/**
 * Flatten one archive row into the fields the dashboard shows.
 * @param {object} row - arc_audits item.
 * @returns {object} normalized video.
 */
export function normalizeArchive(row) {
  const archive = row?.Archive ?? {}
  const stat = archive.stat ?? row?.stat ?? {}
  return {
    bvid: archive.bvid ?? '',
    aid: archive.aid ?? stat.aid ?? 0,
    title: archive.title ?? '(无标题)',
    publishedAt: archive.ptime ? new Date(archive.ptime * 1000).toISOString() : '',
    view: stat.view ?? 0,
    like: stat.like ?? 0,
    coin: stat.coin ?? 0,
    favorite: stat.favorite ?? 0,
    reply: stat.reply ?? 0,
    danmaku: stat.danmaku ?? 0,
    share: stat.share ?? 0,
  }
}
