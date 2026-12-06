/**
 * 期数一致性检查。
 *
 * 血泪教训（2026-11-30）：把「第6期」改成「第5期」时只改了开头和封面，
 * 结尾那句「第六期，收工」没动，片子发出去被主人发现，只能删稿重做。
 * 所以这个模块把「脚本里出现的期数」全部找出来，对不上就报。
 * @module dsh-nighttalk/lib/verify
 */

const CN_DIGITS = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/**
 * Parse a Chinese or Arabic episode number.
 * @param {string} raw - like `12`, `012`, `十二`, `十`.
 * @returns {number | null} episode number.
 */
export function parseEpisode(raw) {
  const text = String(raw ?? '').trim()
  if (/^\d+$/.test(text)) return Number(text)
  if (text === '十') return 10
  const match = /^([一二三四五六七八九])?十([一二三四五六七八九])?$/.exec(text)
  if (match) {
    const tens = match[1] ? CN_DIGITS[match[1]] : 1
    const ones = match[2] ? CN_DIGITS[match[2]] : 0
    return tens * 10 + ones
  }
  if (text.length === 1 && text in CN_DIGITS) return CN_DIGITS[text]
  return null
}

/**
 * Find every mention of 第X期 in the script.
 * @param {string[]} lines - script lines.
 * @returns {Array<{ line: number, text: string, episode: number | null }>} mentions.
 */
export function findEpisodes(lines) {
  const mentions = []
  lines.forEach((line, index) => {
    const pattern = /第\s*([0-9]+|[一二三四五六七八九十]+)\s*期/g
    let match
    while ((match = pattern.exec(line)) !== null) {
      mentions.push({ line: index + 1, text: match[0], episode: parseEpisode(match[1]) })
    }
  })
  return mentions
}

/**
 * Check a script against the intended episode number.
 * @param {string[]} lines - script lines.
 * @param {number} expected - intended episode.
 * @returns {{ ok: boolean, mentions: Array<object>, problems: string[] }} result.
 */
export function checkEpisode(lines, expected) {
  const mentions = findEpisodes(lines)
  const problems = []
  if (!mentions.length) problems.push('脚本里没有出现「第X期」——开头或结尾是不是漏了？')
  for (const mention of mentions) {
    if (mention.episode === null) problems.push(`第 ${mention.line} 行的「${mention.text}」读不出期数`)
    else if (mention.episode !== expected) {
      problems.push(`第 ${mention.line} 行写的是「${mention.text}」，应该是第 ${expected} 期`)
    }
  }
  return { ok: problems.length === 0, mentions, problems }
}
