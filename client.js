/**
 * dsh-bili-dashboard —— 客户端半边：右侧浮出的数据面板。
 *
 * 为什么不做成整页：主人要的是「顺手看一眼」，不是再开一个页面。
 * 所以是一枚常驻的边缘小按钮 + 右滑面板：点开就有数，关掉不挡事。
 *
 * 数据流：面板 → 同源 fetch `/dsh-bili-dashboard/api/summary` → 宿主读创作中心。
 * 面板自己不算数据、不存凭据，只负责画。
 */
window.__ModuleLoader__.load({
  id: 'dsh-bili-dashboard',
  factory(require) {
    const React = require('react')
    const { createElement: h, useCallback, useEffect, useMemo, useState } = React

    const API = '/dsh-bili-dashboard/api/summary'
    const CSS_ID = 'dsh-bili-dashboard/panel.css'

    const CSS = `
      .bdw-root{position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:60;display:flex;align-items:center;gap:0;font-family:inherit}
      .bdw-handle{writing-mode:vertical-rl;text-orientation:upright;letter-spacing:2px;padding:14px 6px;border-radius:8px 0 0 8px;background:var(--dsw-alias-brand-primary,#3ec6f0);color:#fff;font-size:12px;line-height:1;cursor:pointer;border:none;box-shadow:0 4px 14px rgba(0,0,0,.18);opacity:.92}
      .bdw-handle:hover{opacity:1}
      .bdw-panel{width:330px;max-height:78vh;overflow-y:auto;background:var(--dsw-alias-bg-layer-1,#141a21);color:var(--dsw-alias-label-primary,#e8eef5);border:1px solid var(--dsw-alias-border-l2,#2a3542);border-right:none;border-radius:10px 0 0 10px;box-shadow:-6px 0 24px rgba(0,0,0,.28);padding:14px 14px 18px}
      .bdw-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:10px}
      .bdw-title{font-size:14px;font-weight:600;margin:0}
      .bdw-sub{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b98a8)}
      .bdw-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
      .bdw-card{border:1px solid var(--dsw-alias-border-l2,#2a3542);border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-base,#0f151b)}
      .bdw-card-k{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b98a8)}
      .bdw-card-v{font-size:20px;font-weight:600;line-height:1.3;font-variant-numeric:tabular-nums}
      .bdw-delta{font-size:11px;color:#4ade80}
      .bdw-delta.zero{color:var(--dsw-alias-label-tertiary,#8b98a8)}
      .bdw-list{display:flex;flex-direction:column;gap:6px}
      .bdw-row{display:grid;grid-template-columns:38px 1fr auto;gap:8px;align-items:center;font-size:12px;padding:6px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,#2a3542)}
      .bdw-row:last-child{border-bottom:none}
      .bdw-date{color:var(--dsw-alias-label-tertiary,#8b98a8);font-variant-numeric:tabular-nums}
      .bdw-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .bdw-view{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#b9c5d4)}
      .bdw-foot{display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b98a8)}
      .bdw-btn{background:transparent;border:1px solid var(--dsw-alias-border-l2,#2a3542);color:inherit;border-radius:6px;padding:4px 10px;font-size:11px;cursor:pointer}
      .bdw-btn:hover{border-color:var(--dsw-alias-brand-primary,#3ec6f0)}
      .bdw-err{font-size:12px;line-height:1.6;color:#f87171;word-break:break-word}
      .bdw-hint{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#8b98a8)}
    `

    function ensureCss() {
      if (document.getElementById(CSS_ID)) return () => {}
      const tag = document.createElement('style')
      tag.id = CSS_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
      return () => { tag.remove() }
    }

    function fmt(n) {
      const v = Number(n ?? 0)
      if (!Number.isFinite(v)) return '0'
      return v.toLocaleString('en-US')
    }

    function shortDate(iso) {
      if (!iso) return '--'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return '--'
      return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }

    function Card({ label, value, delta }) {
      const hasDelta = Number(delta ?? 0) !== 0
      return h('div', { className: 'bdw-card' },
        h('div', { className: 'bdw-card-k' }, label),
        h('div', { className: 'bdw-card-v' }, fmt(value)),
        h('div', { className: `bdw-delta${hasDelta ? '' : ' zero'}` },
          hasDelta ? `+${fmt(delta)} 昨日` : '昨日 0'),
      )
    }

    function Panel() {
      const [open, setOpen] = useState(false)
      const [state, setState] = useState({ status: 'idle' })
      const [spin, setSpin] = useState(false)

      const load = useCallback(async () => {
        setSpin(true)
        setState(prev => ({ ...prev, status: prev.data ? 'refreshing' : 'loading' }))
        try {
          const res = await fetch(`${API}?limit=6`, { credentials: 'same-origin' })
          const body = await res.json()
          if (!body?.ok) throw new Error(body?.error ?? `HTTP ${res.status}`)
          setState({ status: 'ready', data: body })
        } catch (error) {
          setState({ status: 'error', error: error?.message ?? String(error) })
        } finally {
          setSpin(false)
        }
      }, [])

      useEffect(() => {
        if (open && state.status === 'idle') void load()
      }, [open, state.status, load])

      const data = state.data
      const rows = useMemo(() => (data?.videos ?? []).slice(0, 6), [data])
      const fetched = data?.fetchedAt ? new Date(data.fetchedAt) : null
      const stamp = fetched
        ? `${String(fetched.getHours()).padStart(2, '0')}:${String(fetched.getMinutes()).padStart(2, '0')}`
        : ''

      if (!open) {
        return h('div', { className: 'bdw-root' },
          h('button', {
            className: 'bdw-handle',
            type: 'button',
            title: 'B站 数据看板',
            onClick: () => setOpen(true),
          }, '数据'),
        )
      }

      return h('div', { className: 'bdw-root' },
        h('div', { className: 'bdw-panel' },
          h('div', { className: 'bdw-head' },
            h('h3', { className: 'bdw-title' }, 'B站 数据'),
            h('span', { className: 'bdw-sub' }, stamp ? `更新 ${stamp}` : ''),
          ),

          state.status === 'loading' && h('div', { className: 'bdw-hint' }, '读取中…'),
          state.status === 'error' && h('div', { className: 'bdw-err' },
            '读取失败：', state.error,
          ),

          data && h('div', null,
            h('div', { className: 'bdw-grid' },
              h(Card, { label: '总播放', value: data.totals.view, delta: data.increments.view }),
              h(Card, { label: '总粉丝', value: data.totals.fans, delta: data.increments.fans }),
              h(Card, { label: '总点赞', value: data.totals.like, delta: data.increments.like }),
              h(Card, { label: '总投币', value: data.totals.coin, delta: data.increments.coin }),
            ),
            h('div', { className: 'bdw-list' },
              rows.map(video => h('div', { className: 'bdw-row', key: video.bvid || video.aid },
                h('span', { className: 'bdw-date' }, shortDate(video.publishedAt)),
                h('span', { className: 'bdw-name', title: video.title }, video.title),
                h('span', { className: 'bdw-view' }, fmt(video.view)),
              )),
            ),
          ),

          h('div', { className: 'bdw-foot' },
            h('button', {
              className: 'bdw-btn', type: 'button', disabled: spin,
              onClick: () => { void load() },
            }, spin ? '刷新中…' : '刷新'),
            h('button', {
              className: 'bdw-btn', type: 'button',
              onClick: () => setOpen(false),
            }, '收起'),
          ),
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const disposeCss = ensureCss()
        ctx.effect(() => disposeCss)
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'bili-dashboard',
          order: 1200,
        }, Panel))
      },
    }
  },
})
