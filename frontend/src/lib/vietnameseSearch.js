// Chuẩn hóa tiếng Việt có dấu / không dấu (đ -> d) để phục vụ tìm kiếm linh hoạt.
export function normalizeVietnamese(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
}

function collapseRepeats(word) {
  return word.replace(/(.)\1+/g, '$1')
}

function decodeTelexTone(word) {
  if (word.length < 3) return ''
  const collapsed = collapseRepeats(word)
  const wDecoded = collapsed
    .replace(/([aou])w/g, '$1')
    .replace(/([aeiou][bcdfghklmnpqrstvwxyz]*)w/g, '$1')
    .replace(/w/g, 'u')
  const stripped = collapseRepeats(wDecoded[0] + wDecoded.slice(1).replace(/[sfrxj]/g, ''))
  return stripped.length >= 2 && stripped !== word && stripped !== collapsed ? stripped : ''
}

function damerauLevenshtein(a, b) {
  const m = a.length
  const n = b.length
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost)
      }
      dp[i][j] = val
    }
  }
  return dp[m][n]
}

function directTokenScore(targetText, targetWords, token) {
  let best = 0
  for (let i = 0; i < targetWords.length; i++) {
    const w = targetWords[i]
    if (w === token) best = Math.max(best, i === 0 ? 25 : 20)
    else if (w.startsWith(token)) best = Math.max(best, i === 0 ? 18 : 14)
  }
  if (best === 0 && (token.length >= 3 || /^\d+$/.test(token)) && targetText.includes(token)) {
    best = 6
  }
  return best
}

function telexTokenScore(targetText, targetWords, token) {
  const direct = directTokenScore(targetText, targetWords, token)
  if (direct > 0) return direct
  let best = 0
  const collapsed = collapseRepeats(token)
  if (collapsed.length >= 2 && collapsed !== token) {
    const score = directTokenScore(targetText, targetWords, collapsed)
    if (score > 0) best = Math.max(best, Math.max(2, score - 2))
  }
  const telex = decodeTelexTone(token)
  if (telex) {
    for (let i = 0; i < targetWords.length; i++) {
      const w = targetWords[i]
      if (w === telex) best = Math.max(best, i === 0 ? 16 : 12)
      else if (telex.length >= 4 && w.startsWith(telex)) best = Math.max(best, i === 0 ? 10 : 8)
    }
  }
  return best
}

function fuzzyTokenScore(targetText, targetWords, token) {
  const telex = telexTokenScore(targetText, targetWords, token)
  if (telex > 0) return telex
  const collapsed = collapseRepeats(token)
  const candidates = collapsed !== token ? [token, collapsed] : [token]
  let best = 0
  for (const cand of candidates) {
    if (cand.length < 3) continue
    const maxDist = cand.length <= 5 ? 1 : 2
    for (const w of targetWords) {
      if (Math.abs(w.length - cand.length) <= maxDist && damerauLevenshtein(cand, w) <= maxDist) {
        best = Math.max(best, 3)
      } else if (cand.length >= 4 && w.length > cand.length && damerauLevenshtein(cand, w.slice(0, cand.length)) <= 1) {
        best = Math.max(best, 2)
      }
    }
  }
  return best
}

// Lọc theo 3 tầng (khớp trực tiếp/tiền tố -> Telex/lặp phím -> sửa lỗi chính tả), tự hạ tầng nếu chưa có kết quả.
export function filterByVietnameseSearch(items, query, getSearchText) {
  const normalizedQuery = normalizeVietnamese(query).trim()
  if (!normalizedQuery) return items
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return items

  const prepared = items.map((item, index) => {
    const text = normalizeVietnamese(getSearchText(item)).trim()
    return { item, index, text, words: text ? text.split(/\s+/) : [] }
  })

  for (const scorer of [directTokenScore, telexTokenScore, fuzzyTokenScore]) {
    const matches = []
    for (const entry of prepared) {
      let total = entry.text.startsWith(normalizedQuery) ? 40 : entry.text.includes(normalizedQuery) ? 20 : 0
      let matchedAll = true
      for (const token of tokens) {
        const score = scorer(entry.text, entry.words, token)
        if (score <= 0) {
          matchedAll = false
          break
        }
        total += score
      }
      if (matchedAll) matches.push({ item: entry.item, index: entry.index, score: total })
    }
    if (matches.length > 0) {
      matches.sort((a, b) => b.score - a.score || a.index - b.index)
      return matches.map(m => m.item)
    }
  }
  return []
}
