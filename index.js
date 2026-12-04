/**
 * dsh-bili-dashboard — 在 DSH 里看 B 站数据。
 *
 * 三个只读工具：账号总览、逐条稿件、两条对比。凭据复用本机已有的 B站 登录态，
 * 插件不保存、不上传任何密钥。
 * @module dsh-bili-dashboard
 */

import { defineTool } from '@deepseek-ai/dsh-tools'
import { registerRoutes } from './lib/api.js'
import { fetchOverview, fetchVideos, loadCredential } from './lib/bili.js'
import { clip, num, pct, shortDate, table } from './lib/table.js'

/** Services this plugin needs before it can register tools and the panel API. */
export const inject = ['tools', 'webServer']

/** Tool result shape: one text block for the model. */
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
 * Wrap model-facing text in the canonical result shape.
 * @param {string} text - markdown text.
 * @returns {{ text: string }} tool result.
 */
function textResult(text) {
  return { text }
}

/**
 * Turn a caught error into one readable line.
 * @param {unknown} error - thrown value.
 * @returns {string} message.
 */
function explain(error) {
  const message = error instanceof Error ? error.message : String(error)
  if (/凭据/.test(message)) return `${message}\n\n提示：先在终端跑一次 bili-cli 的登录（扫码），本插件会复用那份登录态。`
  return message
}

/**
 * Register the dashboard tools.
 * @param {object} ctx - plugin context.
 * @returns {void}
 */
export function apply(ctx) {
  ctx.effect(() => ctx.tools.register(overviewTool()))
  ctx.effect(() => ctx.tools.register(videosTool()))
  ctx.effect(() => ctx.tools.register(compareTool()))

  // 侧边面板用的同源只读接口；服务不存在时安静跳过，不影响三个工具。
  const server = ctx.webServer ?? ctx.get?.('webServer')
  if (server && typeof server.register === 'function') {
    const disposers = []
    ctx.effect(() => {
      registerRoutes(ctx, (kind, path, handler) => {
        disposers.push(server.register({ kind, path, handler }))
      })
      return () => {
        for (const dispose of disposers.splice(0)) {
          try { dispose?.() } catch {}
        }
      }
    })
  }
}

/**
 * `bili_dash_overview`: account totals plus yesterday's deltas.
 * @returns {object} tool definition.
 */
function overviewTool() {
  return defineTool({
    name: 'bili_dash_overview',
    description: '读取自己的 B站 账号总览：总播放、总粉丝、总点赞、总投币，以及昨日增量。数据来自创作中心，只读。',
    parameters: {},
    output: textOutput(),
    timeoutMs: 30000,
    isConcurrencySafe: () => true,
    async execute(_args, exec) {
      try {
        const { cookie, source } = await loadCredential()
        const stat = await fetchOverview(cookie, exec?.signal)
        const rows = [
          ['总播放', num(stat.total_click), `+${num(stat.incr_click)}`],
          ['总粉丝', num(stat.total_fans), `+${num(stat.incr_fans)}`],
          ['总点赞', num(stat.total_like), `+${num(stat.incr_like)}`],
          ['总投币', num(stat.total_coin), `+${num(stat.inc_coin)}`],
          ['总收藏', num(stat.total_fav), `+${num(stat.inc_fav)}`],
          ['总评论', num(stat.total_reply), `+${num(stat.incr_reply)}`],
          ['总分享', num(stat.total_share), `+${num(stat.inc_share)}`],
        ]
        const text = [
          '## B站 账号总览',
          '',
          table(['指标', '累计', '昨日'], rows, 'right'),
          '',
          `> 数据源：创作中心 · 凭据：${source}`,
        ].join('\n')
        return textResult(text)
      } catch (error) {
        return textResult(`读取失败：${explain(error)}`)
      }
    },
  })
}

/**
 * `bili_dash_videos`: recent videos with per-video stats.
 * @returns {object} tool definition.
 */
function videosTool() {
  return defineTool({
    name: 'bili_dash_videos',
    description: '列出最近 n 条已发布稿件及其数据：播放、点赞、投币、收藏、评论、互动率。只读。',
    parameters: {
      limit: { type: 'integer', description: '看最近几条（1–30，默认 10）。' },
    },
    output: textOutput(),
    timeoutMs: 30000,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      try {
        const limit = Math.min(Math.max(Number(args?.limit ?? 10) || 10, 1), 30)
        const { cookie } = await loadCredential()
        const videos = await fetchVideos(cookie, 1, limit, exec?.signal)
        if (!videos.length) return textResult('还没有已发布的稿件。')
        const rows = videos.slice(0, limit).map(video => [
          shortDate(video.publishedAt),
          clip(video.title, 16),
          num(video.view),
          num(video.like),
          num(video.coin),
          num(video.favorite),
          num(video.reply),
          pct(video.like + video.coin + video.favorite + video.reply, video.view),
        ])
        const totalViews = videos.reduce((sum, video) => sum + video.view, 0)
        const best = videos.reduce((a, b) => (b.view > a.view ? b : a), videos[0])
        const text = [
          `## 最近 ${videos.length} 条稿件`,
          '',
          table(['日期', '标题', '播放', '赞', '币', '藏', '评', '互动率'], rows, 'left'),
          '',
          `- 合计播放：**${num(totalViews)}**`,
          `- 最高：**${clip(best.title, 20)}**（${num(best.view)} 播放）`,
          `- 平均互动率：**${pct(videos.reduce((s, v) => s + v.like + v.coin + v.favorite + v.reply, 0), totalViews)}**`,
        ].join('\n')
        return textResult(text)
      } catch (error) {
        return textResult(`读取失败：${explain(error)}`)
      }
    },
  })
}

/**
 * `bili_dash_compare`: two videos side by side.
 * @returns {object} tool definition.
 */
function compareTool() {
  return defineTool({
    name: 'bili_dash_compare',
    description: '并排对比两条稿件的数据，并标出差距最大的一项。两个参数都接受 BV 号。',
    parameters: {
      a: { type: 'string', required: true, description: '第一条稿件 BV 号，例如 BV1xx411c7mD。' },
      b: { type: 'string', required: true, description: '第二条稿件 BV 号。' },
    },
    output: textOutput(),
    timeoutMs: 60000,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      try {
        const a = String(args?.a ?? '').trim()
        const b = String(args?.b ?? '').trim()
        if (!a || !b) return textResult('需要两条 BV 号。')
        const { cookie } = await loadCredential()
        const videos = await fetchVideos(cookie, 1, 50, exec?.signal)
        const pick = (bvid) => videos.find(video => video.bvid.toUpperCase() === bvid.toUpperCase())
        const left = pick(a)
        const right = pick(b)
        const missing = [(!left ? a : ''), (!right ? b : '')].filter(Boolean)
        if (missing.length) {
          return textResult(`在最近 50 条里没有找到：${missing.join('、')}。更早的稿件暂不支持逐条对比。`)
        }
        const metrics = [
          ['播放', 'view'], ['点赞', 'like'], ['投币', 'coin'],
          ['收藏', 'favorite'], ['评论', 'reply'], ['弹幕', 'danmaku'], ['分享', 'share'],
        ]
        const rows = metrics.map(([label, key]) => [label, num(left[key]), num(right[key])])
        const gaps = metrics
          .map(([label, key]) => ({ label, gap: Math.abs(left[key] - right[key]) }))
          .sort((x, y) => y.gap - x.gap)
        const top = gaps[0]
        const text = [
          '## 两条稿件对比',
          '',
          `- A：**${clip(left.title, 24)}**（${left.bvid}）`,
          `- B：**${clip(right.title, 24)}**（${right.bvid}）`,
          '',
          table(['指标', 'A', 'B'], rows, 'left'),
          '',
          `差距最大的一项：**${top.label}**，相差 **${num(top.gap)}**。`,
        ].join('\n')
        return textResult(text)
      } catch (error) {
        return textResult(`对比失败：${explain(error)}`)
      }
    },
  })
}
