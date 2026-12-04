/**
 * Markdown 表格与数字格式化。
 * @module dsh-bili-dashboard/lib/table
 */

/**
 * Group digits for readability.
 * @param {number} value - raw number.
 * @returns {string} formatted number.
 */
export function num(value) {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n)) return '0'
  return n.toLocaleString('en-US')
}

/**
 * Percentage with one decimal; returns `—` when the base is zero.
 * @param {number} part - numerator.
 * @param {number} whole - denominator.
 * @returns {string} like `12.3%`.
 */
export function pct(part, whole) {
  const w = Number(whole ?? 0)
  if (!w) return '—'
  return `${((Number(part ?? 0) / w) * 100).toFixed(1)}%`
}

/**
 * Render rows as a GitHub-flavored markdown table.
 * @param {string[]} headers - column headers.
 * @param {Array<Array<string | number>>} rows - cell values.
 * @param {'left' | 'right'} [align] - numeric columns align right.
 * @returns {string} markdown table.
 */
export function table(headers, rows, align = 'left') {
  if (!rows.length) return '_（暂无数据）_'
  const head = `| ${headers.join(' | ')} |`
  const sep = `| ${headers.map(() => (align === 'right' ? '---:' : '---')).join(' | ')} |`
  const body = rows.map(cells => `| ${cells.join(' | ')} |`).join('\n')
  return [head, sep, body].join('\n')
}

/**
 * Shorten a title so a table row stays readable.
 * @param {string} title - full title.
 * @param {number} [max] - max characters.
 * @returns {string} shortened title.
 */
export function clip(title, max = 18) {
  const text = String(title ?? '').trim()
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

/**
 * Render an ISO timestamp as `MM-DD`.
 * @param {string} iso - ISO timestamp.
 * @returns {string} short date or `—`.
 */
export function shortDate(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${month}-${day}`
}
