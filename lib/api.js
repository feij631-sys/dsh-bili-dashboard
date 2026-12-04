/**
 * 面板用的 HTTP 接口（同源，浏览器直接 fetch）。
 *
 * 只注册两条只读路由：
 *   GET /dsh-bili-dashboard/api/summary   总览 + 最近几条
 * 数据来自创作中心，凭据复用本机登录态。
 * @module dsh-bili-dashboard/lib/api
 */

import { fetchOverview, fetchVideos, loadCredential } from './bili.js'

const PREFIX = '/dsh-bili-dashboard/api'

/**
 * Write JSON with no-store caching.
 * @param {object} res - node response.
 * @param {number} status - HTTP status.
 * @param {unknown} body - JSON body.
 * @returns {void}
 */
function json(res, status, body) {
  const text = JSON.stringify(body)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(text)
}

/**
 * Gather the payload the panel renders.
 * @param {number} limit - how many recent videos to include.
 * @param {AbortSignal} [signal] - abort signal.
 * @returns {Promise<object>} summary payload.
 */
export async function buildSummary(limit = 5, signal) {
  const { cookie } = await loadCredential()
  const [stat, videos] = await Promise.all([
    fetchOverview(cookie, signal),
    fetchVideos(cookie, 1, limit, signal),
  ])
  return {
    ok: true,
    fetchedAt: new Date().toISOString(),
    totals: {
      view: stat.total_click ?? 0,
      fans: stat.total_fans ?? 0,
      like: stat.total_like ?? 0,
      coin: stat.total_coin ?? 0,
      favorite: stat.total_fav ?? 0,
      reply: stat.total_reply ?? 0,
    },
    increments: {
      view: stat.incr_click ?? 0,
      fans: stat.incr_fans ?? 0,
      like: stat.incr_like ?? 0,
      coin: stat.inc_coin ?? 0,
      favorite: stat.inc_fav ?? 0,
      reply: stat.incr_reply ?? 0,
    },
    videos,
  }
}

/**
 * Register the panel routes on the host web server.
 * @param {object} ctx - plugin context.
 * @param {(kind: 'exact', path: string, handler: Function) => void} register - route registrar.
 * @returns {void}
 */
export function registerRoutes(ctx, register) {
  register('exact', `${PREFIX}/summary`, async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 5) || 5, 1), 20)
      json(res, 200, await buildSummary(limit))
    } catch (error) {
      json(res, 200, {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })
}

/**
 * Expose the route prefix for diagnostics.
 * @returns {string} prefix.
 */
export function apiPrefix() {
  return PREFIX
}
