// 遊戲「詳細面板」截圖的影像處理：從像素找出一串一串的字，並把每個字切成固定大小的小圖，供樣板比對。
// 面板的字是亮青色，所以用顏色就能把字和背景分開；不依賴外部辨識引擎，全部在瀏覽器內完成。

export const GLYPH_W = 10, GLYPH_H = 14

// rgba：Uint8ClampedArray（canvas 的 ImageData.data），回傳每個像素是否為文字。
// 面板文字是亮青色（綠明顯高於紅），而且一定比周圍亮；背景有時也偏亮偏青，所以和「附近的平均亮度」比，而不是用固定門檻
export function textMask(rgba, width, height) {
  const DIFF = 40, CYAN = 25, MIN = 120
  const half = Math.max(8, Math.round(width / 60))
  const W = width + 1, sum = new Float64Array(W * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += rgba[(y * width + x) * 4 + 1]
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row
    }
  }
  const mask = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half), y1 = Math.min(height, y + half + 1)
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4, r = rgba[p], g = rgba[p + 1]
      if (g < MIN || g - r < CYAN) continue
      const x0 = Math.max(0, x - half), x1 = Math.min(width, x + half + 1)
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0))
      if (g - mean >= DIFF) mask[y * width + x] = 1
    }
  }
  return mask
}

// 相連的文字像素歸成一塊，回傳每一塊的外框
export function components(mask, width, height) {
  const seen = new Uint8Array(mask.length), out = [], stack = []
  const maxH = height * 0.08
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue
    let x0 = width, x1 = 0, y0 = height, y1 = 0, n = 0
    stack.push(start); seen[start] = 1
    while (stack.length) {
      const i = stack.pop(), x = i % width, y = (i - x) / width
      n++
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const j = ny * width + nx
        if (mask[j] && !seen[j]) { seen[j] = 1; stack.push(j) }
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    if (n >= 4 && h <= maxH && w <= maxH * 2.5) out.push({ x0, x1, y0, y1, w, h })
  }
  return out
}

// 把同一行、靠得近的塊串成一串字（欄名一串、數值一串；兩者中間的空隙比字距大得多）
export function textRuns(comps) {
  const runs = []
  for (const c of [...comps].sort((a, b) => a.x0 - b.x0)) {
    let best = null
    for (const r of runs) {
      const gap = c.x0 - r.x1
      if (gap > Math.max(r.h, c.h) * 0.7 || gap < -r.h) continue
      const overlap = Math.min(r.y1, c.y1) - Math.max(r.y0, c.y0) + 1
      if (overlap < Math.min(c.h, r.h) * 0.5) continue
      if (!best || r.x1 > best.x1) best = r
    }
    if (best) {
      best.comps.push(c)
      best.x1 = Math.max(best.x1, c.x1); best.y0 = Math.min(best.y0, c.y0); best.y1 = Math.max(best.y1, c.y1); best.h = best.y1 - best.y0 + 1
    } else runs.push({ x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, h: c.h, comps: [c] })
  }
  return runs
}

// 一串字裡左右重疊的塊算同一個字（例如 % 的兩個圈和斜線），回傳由左到右的字框
export function glyphBoxes(run) {
  const boxes = []
  for (const c of [...run.comps].sort((a, b) => a.x0 - b.x0)) {
    const last = boxes[boxes.length - 1]
    if (last && c.x0 <= last.x1) { last.x1 = Math.max(last.x1, c.x1); last.y0 = Math.min(last.y0, c.y0); last.y1 = Math.max(last.y1, c.y1) } else boxes.push({ x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1 })
  }
  return boxes
}

// 把一個字縮成 GLYPH_W × GLYPH_H 的灰階小圖（0～1），另外記下相對於整行的寬、高與上下位置
export function glyphFeature(mask, width, box, run) {
  const w = box.x1 - box.x0 + 1, h = box.y1 - box.y0 + 1
  const cells = new Float32Array(GLYPH_W * GLYPH_H)
  for (let gy = 0; gy < GLYPH_H; gy++) for (let gx = 0; gx < GLYPH_W; gx++) {
    const xa = box.x0 + Math.floor(gx * w / GLYPH_W), xb = Math.max(box.x0 + Math.floor((gx + 1) * w / GLYPH_W), xa + 1)
    const ya = box.y0 + Math.floor(gy * h / GLYPH_H), yb = Math.max(box.y0 + Math.floor((gy + 1) * h / GLYPH_H), ya + 1)
    let sum = 0
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) sum += mask[y * width + x]
    cells[gy * GLYPH_W + gx] = sum / ((xb - xa) * (yb - ya))
  }
  return { cells, relW: w / run.h, relH: h / run.h, relY: ((box.y0 + box.y1) / 2 - run.y0) / run.h }
}
