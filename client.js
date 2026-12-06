/**
 * dsh-bili-dashboard —— 客户端半边：可拖动、可弹出的数据面板。
 *
 * 三件事：
 *   1. 点右边「数据」按钮 → 面板打开；
 *   2. 面板**按住顶部就能拖**，位置记在 localStorage；
 *   3. 面板里点「弹出」→ 用 Document Picture-in-Picture 开一个**真正的浮窗**：
 *      永远在最上层，离开 DSH 也能在桌面 / B站 上看到，配色一致。
 *
 * 数据来自同源接口 `/dsh-bili-dashboard/api/summary`，面板自己不算数据。
 */
window.__ModuleLoader__.load({
  id: 'dsh-bili-dashboard',
  factory(require) {
    const React = require('react')
    const { createElement: h, useCallback, useEffect, useRef, useState } = React

    const API = '/dsh-bili-dashboard/api/summary'
    const CSS_ID = 'dsh-bili-dashboard/panel.css'
    const POS_KEY = 'dsh-bili-dashboard:pos'

    const CSS = `
      .bdw-root{position:fixed;z-index:60;display:flex;align-items:center;gap:0;touch-action:none}
      .bdw-handle{writing-mode:vertical-rl;text-orientation:upright;letter-spacing:2px;padding:14px 6px;border-radius:8px 0 0 8px;background:var(--dsw-alias-brand-primary,#3ec6f0);color:#fff;font-size:12px;line-height:1;cursor:pointer;border:none;box-shadow:0 4px 14px rgba(0,0,0,.18);opacity:.92}
      .bdw-handle:hover{opacity:1}
      .bdw-panel{width:330px;max-height:74vh;overflow-y:auto;background:var(--dsw-alias-bg-layer-1,#141a21);color:var(--dsw-alias-label-primary,#e8eef5);border:1px solid var(--dsw-alias-border-l2,#2a3542);border-radius:10px;box-shadow:-6px 0 24px rgba(0,0,0,.28);padding:0 0 10px}
      .bdw-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px 8px;user-select:none;border-bottom:.5px solid var(--dsw-alias-border-l2,#2a3542)}
      .bdw-head.bdw-draggable{cursor:grab}
      .bdw-panel.bdw-compact{width:196px}
      .bdw-panel.bdw-compact .bdw-list{display:none}
      .bdw-panel.bdw-compact .bdw-grid{grid-template-columns:1fr 1fr;gap:6px;padding:10px 10px 0}
      .bdw-panel.bdw-compact .bdw-card{padding:6px 7px}
      .bdw-panel.bdw-compact .bdw-card-v{font-size:16px}
      .bdw-btn.on{border-color:var(--dsw-alias-brand-primary,#3ec6f0);color:var(--dsw-alias-brand-primary,#3ec6f0)}
      .bdw-head:active{cursor:grabbing}
      .bdw-title{font-size:14px;font-weight:600;margin:0}
      .bdw-sub{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b98a8)}
      .bdw-tools{display:flex;gap:6px;align-items:center}
      .bdw-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:12px 14px 0}
      .bdw-card{border:1px solid var(--dsw-alias-border-l2,#2a3542);border-radius:8px;padding:8px 10px;background:var(--dsw-alias-bg-base,#0f151b)}
      .bdw-card-k{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b98a8)}
      .bdw-card-v{font-size:20px;font-weight:600;line-height:1.3;font-variant-numeric:tabular-nums}
      .bdw-delta{font-size:11px;color:#4ade80}
      .bdw-delta.zero{color:var(--dsw-alias-label-tertiary,#8b98a8)}
      .bdw-list{display:flex;flex-direction:column;padding:4px 14px 0}
      .bdw-row{display:grid;grid-template-columns:38px 1fr auto;gap:8px;align-items:center;font-size:12px;padding:6px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,#2a3542)}
      .bdw-row:last-child{border-bottom:none}
      .bdw-date{color:var(--dsw-alias-label-tertiary,#8b98a8);font-variant-numeric:tabular-nums}
      .bdw-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .bdw-view{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#b9c5d4)}
      .bdw-foot{display:flex;justify-content:space-between;align-items:center;margin:10px 14px 0;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b98a8)}
      .bdw-btn{background:transparent;border:1px solid var(--dsw-alias-border-l2,#2a3542);color:inherit;border-radius:6px;padding:4px 10px;font-size:11px;cursor:pointer}
      .bdw-btn:hover{border-color:var(--dsw-alias-brand-primary,#3ec6f0)}
      .bdw-err{font-size:12px;line-height:1.6;color:#f87171;word-break:break-word;padding:12px 14px}
      .bdw-hint{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#8b98a8);padding:12px 14px}
    `

    /** 弹出窗共用样式（浮窗里要重新注入一次）。 */
    const PIP_CSS = `
      :root{--bg:#0b1218;--card:#121a22;--line:#22303c;--text:#e8eef5;--dim:#8b98a8;--accent:#7fe0f0;--good:#4ade80}
      *{box-sizing:border-box}
      body{margin:0;background:var(--bg);color:var(--text);font:13px/1.5 "Microsoft YaHei",system-ui,sans-serif;padding:10px 12px 6px;display:flex;flex-direction:column;gap:8px;height:100vh;-webkit-user-select:none;user-select:none}
      header{display:flex;align-items:baseline;justify-content:space-between}
      h1{font-size:14px;margin:0}
      .stamp{font-size:11px;color:var(--dim)}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
      .card{border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:var(--card)}
      .k{font-size:11px;color:var(--dim)}
      .v{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}
      .d{font-size:11px;color:var(--dim)}
      .d.up{color:var(--good)}
      .list{flex:1;min-height:0;overflow:auto}
      .row{display:grid;grid-template-columns:40px 1fr auto;gap:8px;padding:6px 0;border-bottom:.5px solid var(--line);font-size:12px}
      .date{color:var(--dim)}
      .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .view{color:var(--dim);font-variant-numeric:tabular-nums}
      footer{display:flex;justify-content:space-between;align-items:center}
      button{background:transparent;border:1px solid var(--line);color:inherit;border-radius:6px;padding:4px 10px;font-size:11px;cursor:pointer;font-family:inherit}
      .err{color:#f87171;font-size:12px}
    `

    function ensureCss() {
      if (document.getElementById(CSS_ID)) return () => {}
      const tag = document.createElement('style')
      tag.id = CSS_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
      return () => { tag.remove() }
    }

    const fmt = (n) => {
      const v = Number(n ?? 0)
      return Number.isFinite(v) ? v.toLocaleString('en-US') : '0'
    }
    const shortDate = (iso) => {
      if (!iso) return '--'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return '--'
      return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    const clock = (iso) => {
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return ''
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    }

    /**
     * 把数据画进任意 document（主面板与浮窗共用）。
     * @param {Document} doc - 目标文档。
     * @param {object} data - /api/summary 的结果。
     */
    function paint(doc, data) {
      const root = doc.querySelector('[data-bdw-body]')
      if (!root) return
      const t = data.totals, i = data.increments
      const card = (label, value, delta) => {
        const up = Number(delta ?? 0) !== 0
        return `<div class="card"><div class="k">${label}</div><div class="v">${fmt(value)}</div>` +
          `<div class="d${up ? ' up' : ''}">${up ? `+${fmt(delta)} 昨日` : '昨日 0'}</div></div>`
      }
      root.innerHTML =
        `<div class="grid">${card('总播放', t.view, i.view)}${card('总粉丝', t.fans, i.fans)}` +
        `${card('总点赞', t.like, i.like)}${card('总投币', t.coin, i.coin)}</div>` +
        `<div class="list">` + (data.videos || []).map((v) =>
          `<div class="row"><span class="date">${shortDate(v.publishedAt)}</span>` +
          `<span class="name" title="${String(v.title).replace(/"/g, '&quot;')}">${v.title}</span>` +
          `<span class="view">${fmt(v.view)}</span></div>`).join('') + `</div>`
      const stamp = doc.querySelector('[data-bdw-stamp]')
      if (stamp) stamp.textContent = '更新 ' + clock(data.fetchedAt)
    }

    function Panel() {
      const [open, setOpen] = useState(false)
      const [state, setState] = useState({ status: 'idle' })
      const [spin, setSpin] = useState(false)
      // 停靠边：贴右（默认）或贴左
      const [dock, setDock] = useState(() => {
        try { return localStorage.getItem('dsh-bili-dashboard:dock') || 'right' } catch { return 'right' }
      })
      // 自由 / 固定
      const [freeMode, setFreeMode] = useState(() => {
        try { return localStorage.getItem('dsh-bili-dashboard:drag') !== 'locked' } catch { return true }
      })
      // 自由拖动后的位置；null = 跟随停靠边
      const [floatPos, setFloatPos] = useState(() => {
        try {
          const raw = localStorage.getItem('dsh-bili-dashboard:freePos')
          return raw ? JSON.parse(raw) : null
        } catch { return null }
      })
      const [compact, setCompact] = useState(() => {
        try { return localStorage.getItem('dsh-bili-dashboard:compact') === '1' } catch { return false }
      })
      const [pipOpen, setPipOpen] = useState(false)
      const rootRef = useRef(null)
      const pipWin = useRef(null)
      const dragRef = useRef({ on: false, dx: 0, dy: 0 })

      const load = useCallback(async () => {
        setSpin(true)
        setState(prev => ({ ...prev, status: prev.data ? 'refreshing' : 'loading' }))
        try {
          const res = await fetch(`${API}?limit=6`, { credentials: 'same-origin' })
          const body = await res.json()
          if (!body?.ok) throw new Error(body?.error ?? `HTTP ${res.status}`)
          setState({ status: 'ready', data: body })
          if (pipWin.current && !pipWin.current.closed) paint(pipWin.current.document, body)
        } catch (error) {
          setState({ status: 'error', error: error?.message ?? String(error) })
        } finally {
          setSpin(false)
        }
      }, [])

      useEffect(() => {
        if (open && state.status === 'idle') void load()
      }, [open, state.status, load])

      // 拖动：过程中只改样式，松手才 setState 一次（拖死过一次，不能再犯）
      useEffect(() => {
        const onMove = (event) => {
          const st = dragRef.current
          if (!st.on) return
          const el = rootRef.current
          if (!el) return
          const x = Math.min(Math.max(event.clientX - st.dx, 0), Math.max(0, window.innerWidth - 80))
          const y = Math.min(Math.max(event.clientY - st.dy, 0), Math.max(0, window.innerHeight - 60))
          el.style.left = x + 'px'
          el.style.top = y + 'px'
          el.style.right = 'auto'
          el.style.transform = 'none'
        }
        const finish = () => {
          const st = dragRef.current
          if (!st.on) return
          st.on = false
          const el = rootRef.current
          if (!el) return
          const pos = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 0 }
          setFloatPos(pos)
          try { localStorage.setItem('dsh-bili-dashboard:freePos', JSON.stringify(pos)) } catch {}
        }
        window.addEventListener('mousemove', onMove)
        window.addEventListener('mouseup', finish)
        window.addEventListener('blur', finish)
        return () => {
          window.removeEventListener('mousemove', onMove)
          window.removeEventListener('mouseup', finish)
          window.removeEventListener('blur', finish)
        }
      }, [])

      const startDrag = (event) => {
        if (!freeMode) return
        const el = rootRef.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        dragRef.current = { on: true, dx: event.clientX - rect.left, dy: event.clientY - rect.top }
        event.preventDefault()
      }

      /** 自由 / 固定 切换：切到固定时，把当前位置落成坐标，免得跳回边上 */
      const toggleFree = () => {
        if (freeMode) {
          const el = rootRef.current
          if (el) {
            const rect = el.getBoundingClientRect()
            const pos = { x: Math.round(rect.left), y: Math.round(rect.top) }
            setFloatPos(pos)
            try { localStorage.setItem('dsh-bili-dashboard:freePos', JSON.stringify(pos)) } catch {}
          }
          setFreeMode(false)
          try { localStorage.setItem('dsh-bili-dashboard:drag', 'locked') } catch {}
        } else {
          setFreeMode(true)
          try { localStorage.setItem('dsh-bili-dashboard:drag', 'free') } catch {}
        }
      }

      /** 贴左 / 贴右：清掉自由位置，回到边线上 */
      const setSide = (side) => {
        setDock(side)
        setFloatPos(null)
        try {
          localStorage.setItem('dsh-bili-dashboard:dock', side)
          localStorage.removeItem('dsh-bili-dashboard:freePos')
        } catch {}
      }

      const toggleCompact = () => {
        setCompact(prev => {
          const next = !prev
          try { localStorage.setItem('dsh-bili-dashboard:compact', next ? '1' : '0') } catch {}
          return next
        })
      }

      /** 弹出一个**独立小窗**：交给本地服务去拉 Edge 窗口，关掉 DSH 也还在。 */
      const popOutWindow = useCallback(async () => {
        try {
          await fetch('http://127.0.0.1:43117/open', { mode: 'no-cors' })
        } catch (error) {
          alert('没连上本地面板服务（127.0.0.1:43117）。先双击桌面「B站数据面板」把服务起起来。')
        }
      }, [])

      const popOut = useCallback(async () => {
        if (!('documentPictureInPicture' in window)) {
          alert('这个版本不支持浮窗（需要 Edge/Chrome 的文档画中画）。')
          return
        }
        if (pipWin.current && !pipWin.current.closed) { pipWin.current.focus(); return }
        const win = await window.documentPictureInPicture.requestWindow({ width: 360, height: 660 })
        pipWin.current = win
        setPipOpen(true)
        const doc = win.document
        doc.head.innerHTML = `<meta charset="utf-8"><style>${PIP_CSS}</style>`
        doc.body.innerHTML =
          `<header><h1>B站 数据</h1><span class="stamp" data-bdw-stamp>—</span></header>` +
          `<div data-bdw-body></div>` +
          `<footer><button data-bdw-refresh>刷新</button><span class="stamp">浮窗，随便摆</span></footer>`
        doc.querySelector('[data-bdw-refresh]').addEventListener('click', () => { void load() })
        if (state.data) paint(doc, state.data)
        win.addEventListener('pagehide', () => { pipWin.current = null; setPipOpen(false) })
      }, [load, state.data])

      const data = state.data
      const dockRight = dock === 'right'

      const handle = h('button', {
        className: 'bdw-handle',
        type: 'button',
        title: open ? '收起 B站 数据' : '打开 B站 数据',
        onClick: () => setOpen(v => !v),
      }, '数 据')

      const body = open && h('div', { className: 'bdw-panel' + (compact ? ' bdw-compact' : '') },
        h('div', {
          className: 'bdw-head' + (freeMode ? ' bdw-draggable' : ''),
          title: freeMode ? '按住标题可拖动' : '已固定，点「自由」可拖',
          onMouseDown: startDrag,
        },
          h('h3', { className: 'bdw-title' }, 'B站 数据'),
          h('span', { className: 'bdw-sub' }, data ? `更新 ${clock(data.fetchedAt)}` : '—'),
        ),
        state.status === 'loading' && h('div', { className: 'bdw-hint' }, '读取中…'),
        state.status === 'error' && h('div', { className: 'bdw-err' }, '读取失败：', state.error),
        data && h('div', { className: 'bdw-grid' },
          h('div', { className: 'bdw-card' },
            h('div', { className: 'bdw-card-k' }, '总播放'),
            h('div', { className: 'bdw-card-v' }, fmt(data.totals.view)),
            h('div', { className: 'bdw-delta' + (Number(data.increments.view) ? '' : ' zero') },
              Number(data.increments.view) ? `+${fmt(data.increments.view)} 昨日` : '昨日 0')),
          h('div', { className: 'bdw-card' },
            h('div', { className: 'bdw-card-k' }, '总粉丝'),
            h('div', { className: 'bdw-card-v' }, fmt(data.totals.fans)),
            h('div', { className: 'bdw-delta' + (Number(data.increments.fans) ? '' : ' zero') },
              Number(data.increments.fans) ? `+${fmt(data.increments.fans)} 昨日` : '昨日 0')),
          h('div', { className: 'bdw-card' },
            h('div', { className: 'bdw-card-k' }, '总点赞'),
            h('div', { className: 'bdw-card-v' }, fmt(data.totals.like)),
            h('div', { className: 'bdw-delta zero' }, '昨日 0')),
          h('div', { className: 'bdw-card' },
            h('div', { className: 'bdw-card-k' }, '总投币'),
            h('div', { className: 'bdw-card-v' }, fmt(data.totals.coin)),
            h('div', { className: 'bdw-delta zero' }, '昨日 0')),
        ),
        data && h('div', { className: 'bdw-list' },
          (data.videos || []).slice(0, 6).map(video => h('div', { className: 'bdw-row', key: video.bvid || video.aid },
            h('span', { className: 'bdw-date' }, shortDate(video.publishedAt)),
            h('span', { className: 'bdw-name', title: video.title }, video.title),
            h('span', { className: 'bdw-view' }, fmt(video.view)),
          )),
        ),
        h('div', { className: 'bdw-foot' },
          h('div', { className: 'bdw-tools' },
            h('button', { className: 'bdw-btn', type: 'button', disabled: spin, onClick: () => { void load() } },
              spin ? '刷新中…' : '刷新'),
            h('button', {
              className: 'bdw-btn' + (freeMode ? ' on' : ''), type: 'button',
              onClick: toggleFree, title: '自由：可拖动；固定：钉在当前位置',
            }, freeMode ? '自由' : '固定'),
          ),
          h('div', { className: 'bdw-tools' },
            h('button', {
              className: 'bdw-btn' + (dock === 'left' && !floatPos ? ' on' : ''), type: 'button',
              onClick: () => setSide('left'), title: '把「数 据」贴到窗口左边',
            }, '贴左'),
            h('button', {
              className: 'bdw-btn' + (dock === 'right' && !floatPos ? ' on' : ''), type: 'button',
              onClick: () => setSide('right'), title: '把「数 据」贴到窗口右边',
            }, '贴右'),
            h('button', {
              className: 'bdw-btn' + (compact ? ' on' : ''), type: 'button',
              onClick: toggleCompact, title: '窄模式：只留数字，少挡字',
            }, '窄'),
            h('button', {
              className: 'bdw-btn' + (pipOpen ? ' on' : ''), type: 'button',
              className: 'bdw-btn', type: 'button',
              onClick: popOutWindow, title: '弹出一个独立小窗：关掉 DSH 也还在',
            }, '弹出'),
            h('button', {
              className: 'bdw-btn' + (pipOpen ? ' on' : ''), type: 'button',
              onClick: popOut, title: '画中画：当前屏幕最上层（关掉 DSH 会跟着关）',
            }, '画中画'),
            h('button', { className: 'bdw-btn', type: 'button', onClick: () => setOpen(false), title: '收起面板' }, '收起'),
          ),
        ),
      )

      const rootStyle = floatPos
        ? { left: `${floatPos.x}px`, top: `${floatPos.y}px`, right: 'auto', transform: 'none' }
        : (dockRight
          ? { right: 0, left: 'auto', top: '50%', transform: 'translateY(-50%)' }
          : { left: 0, right: 'auto', top: '50%', transform: 'translateY(-50%)' })

      return h('div', { className: 'bdw-root' + (dockRight ? ' bdw-right' : ' bdw-left'), style: rootStyle, ref: rootRef },
        dockRight ? [body, handle] : [handle, body],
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
