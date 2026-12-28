export interface DiffLine {
  type: 'same' | 'added' | 'removed'
  text: string
  oldLineNum?: number
  newLineNum?: number
}

const MAX_LCS_CELLS = 2_000_000

/**
 * Compute a line-by-line diff from `oldText` to `newText`.
 * Trims common prefix/suffix first, then runs LCS DP on the middle chunk
 * (falling back cleanly if the middle region is huge so UI never stalls).
 */
export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.length === 0 ? [] : oldText.split(/\r?\n/)
  const newLines = newText.length === 0 ? [] : newText.split(/\r?\n/)

  let prefix = 0
  const minLen = Math.min(oldLines.length, newLines.length)
  while (prefix < minLen && oldLines[prefix] === newLines[prefix]) {
    prefix += 1
  }

  let oldEnd = oldLines.length
  let newEnd = newLines.length
  while (oldEnd > prefix && newEnd > prefix && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd -= 1
    newEnd -= 1
  }

  const result: DiffLine[] = []

  // Common prefix
  for (let i = 0; i < prefix; i++) {
    result.push({
      type: 'same',
      text: oldLines[i],
      oldLineNum: i + 1,
      newLineNum: i + 1
    })
  }

  const midOld = oldLines.slice(prefix, oldEnd)
  const midNew = newLines.slice(prefix, newEnd)
  const m = midOld.length
  const n = midNew.length

  if (m === 0 && n === 0) {
    // Identical strings
    return result
  }

  if (m === 0) {
    for (let j = 0; j < n; j++) {
      result.push({
        type: 'added',
        text: midNew[j],
        newLineNum: prefix + j + 1
      })
    }
  } else if (n === 0) {
    for (let i = 0; i < m; i++) {
      result.push({
        type: 'removed',
        text: midOld[i],
        oldLineNum: prefix + i + 1
      })
    }
  } else if (m * n > MAX_LCS_CELLS) {
    // Fallback for gigantic diffs to avoid blocking renderer
    for (let i = 0; i < m; i++) {
      result.push({
        type: 'removed',
        text: midOld[i],
        oldLineNum: prefix + i + 1
      })
    }
    for (let j = 0; j < n; j++) {
      result.push({
        type: 'added',
        text: midNew[j],
        newLineNum: prefix + j + 1
      })
    }
  } else {
    // Standard LCS DP table using Uint32Array for memory efficiency
    const cols = n + 1
    const dp = new Uint32Array((m + 1) * cols)

    for (let i = m - 1; i >= 0; i--) {
      const rowOffset = i * cols
      const nextRowOffset = (i + 1) * cols
      for (let j = n - 1; j >= 0; j--) {
        if (midOld[i] === midNew[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1
        } else {
          const down = dp[nextRowOffset + j]
          const right = dp[rowOffset + j + 1]
          dp[rowOffset + j] = down >= right ? down : right
        }
      }
    }

    let i = 0
    let j = 0
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        result.push({
          type: 'same',
          text: midOld[i],
          oldLineNum: prefix + i + 1,
          newLineNum: prefix + j + 1
        })
        i += 1
        j += 1
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        result.push({
          type: 'removed',
          text: midOld[i],
          oldLineNum: prefix + i + 1
        })
        i += 1
      } else {
        result.push({
          type: 'added',
          text: midNew[j],
          newLineNum: prefix + j + 1
        })
        j += 1
      }
    }
    while (i < m) {
      result.push({
        type: 'removed',
        text: midOld[i],
        oldLineNum: prefix + i + 1
      })
      i += 1
    }
    while (j < n) {
      result.push({
        type: 'added',
        text: midNew[j],
        newLineNum: prefix + j + 1
      })
      j += 1
    }
  }

  // Common suffix
  const suffixLen = oldLines.length - oldEnd
  for (let k = 0; k < suffixLen; k++) {
    result.push({
      type: 'same',
      text: oldLines[oldEnd + k],
      oldLineNum: oldEnd + k + 1,
      newLineNum: newEnd + k + 1
    })
  }

  return result
}
