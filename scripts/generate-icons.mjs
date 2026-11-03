import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputDir = resolve(root, 'public/icons')

function crc32(buffer) {
  let crc = ~0
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index]
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return ~crc >>> 0
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])))
  return Buffer.concat([length, typeBuffer, data, crc])
}

function png(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    pixels.copy(raw, row + 1, y * size * 4, (y + 1) * size * 4)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function blend(data, x, y, size, rgb, alpha) {
  if (alpha <= 0 || x < 0 || y < 0 || x >= size || y >= size) return
  const offset = (y * size + x) * 4
  const inverse = 1 - alpha
  data[offset] = Math.round(rgb[0] * alpha + data[offset] * inverse)
  data[offset + 1] = Math.round(rgb[1] * alpha + data[offset + 1] * inverse)
  data[offset + 2] = Math.round(rgb[2] * alpha + data[offset + 2] * inverse)
  data[offset + 3] = Math.round(255 * alpha + data[offset + 3] * inverse)
}

function roundedBox(nx, ny, left, top, right, bottom, radius) {
  const cx = clamp(nx, left + radius, right - radius)
  const cy = clamp(ny, top + radius, bottom - radius)
  const insideX = nx >= left + radius && nx <= right - radius
  const insideY = ny >= top + radius && ny <= bottom - radius
  if (insideX && ny >= top && ny <= bottom) return Math.min(ny - top, bottom - ny)
  if (insideY && nx >= left && nx <= right) return Math.min(nx - left, right - nx)
  const distance = Math.hypot(nx - cx, ny - cy)
  return radius - distance
}

function icon(size) {
  const data = Buffer.alloc(size * size * 4)
  const brand = [17, 94, 89]
  const white = [255, 255, 255]
  const edge = 1.4 / size
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5) / size
      const ny = (y + 0.5) / size
      const background = roundedBox(nx, ny, 0.06, 0.06, 0.94, 0.94, 0.2)
      blend(data, x, y, size, brand, clamp(0.5 + background / edge, 0, 1))
      const bubble = roundedBox(nx, ny, 0.22, 0.2, 0.78, 0.66, 0.12)
      blend(data, x, y, size, white, clamp(0.5 + bubble / edge, 0, 1))
      const tail = 0.075 - Math.hypot(nx - 0.36, ny - 0.7)
      blend(data, x, y, size, white, clamp(0.5 + tail / edge, 0, 1))
      for (const line of [
        { top: 0.34, bottom: 0.39, right: 0.68 },
        { top: 0.44, bottom: 0.49, right: 0.62 },
        { top: 0.54, bottom: 0.59, right: 0.5 },
      ]) {
        const mark = roundedBox(nx, ny, 0.32, line.top, line.right, line.bottom, 0.02)
        blend(data, x, y, size, brand, clamp(0.5 + mark / edge, 0, 1))
      }
    }
  }
  return png(size, data)
}

mkdirSync(outputDir, { recursive: true })
for (const size of [16, 32, 48, 128]) {
  writeFileSync(resolve(outputDir, `icon${size}.png`), icon(size))
}
