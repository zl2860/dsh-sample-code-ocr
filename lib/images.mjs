/**
 * Cross-platform label preparation. Categorizer exports JPEG photos; cropping
 * the central label and rotating it avoids sending a whole portrait photo to
 * the vision model and is the main accuracy win for small handwriting.
 *
 * The JPEG codec is vendored pure JavaScript (see vendor/jpeg-js), so Windows
 * and macOS need no native modules or per-platform runtime.
 */
import path from 'node:path'

import jpeg from './vendor/jpeg-js/index.js'

export const CROP = Object.freeze({ x: 0.15, y: 0.32, width: 0.70, height: 0.36 })
export const SCALE = 2
export const ROTATIONS = Object.freeze([0, 90, 180, 270])

function mediaTypeOf(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp'
  if (bytes.length >= 6 && bytes.subarray(0, 3).toString('ascii') === 'GIF') return 'image/gif'
  return undefined
}

function cropBounds(width, height) {
  const x = Math.max(0, Math.min(width - 1, Math.floor(width * CROP.x)))
  const y = Math.max(0, Math.min(height - 1, Math.floor(height * CROP.y)))
  const w = Math.max(1, Math.min(width - x, Math.round(width * CROP.width)))
  const h = Math.max(1, Math.min(height - y, Math.round(height * CROP.height)))
  return { x, y, width: w, height: h }
}

function cropAndScale(source, crop) {
  const destWidth = Math.max(1, Math.round(crop.width * SCALE))
  const destHeight = Math.max(1, Math.round(crop.height * SCALE))
  const dest = new Uint8Array(destWidth * destHeight * 4)
  const sourceWidth = source.width
  const data = source.data
  for (let dy = 0; dy < destHeight; dy++) {
    const sy = crop.y + ((dy + 0.5) * crop.height / destHeight) - 0.5
    const y0 = Math.max(0, Math.min(source.height - 1, Math.floor(sy)))
    const y1 = Math.max(0, Math.min(source.height - 1, y0 + 1))
    const wy = Math.min(1, Math.max(0, sy - y0))
    for (let dx = 0; dx < destWidth; dx++) {
      const sx = crop.x + ((dx + 0.5) * crop.width / destWidth) - 0.5
      const x0 = Math.max(0, Math.min(sourceWidth - 1, Math.floor(sx)))
      const x1 = Math.max(0, Math.min(sourceWidth - 1, x0 + 1))
      const wx = Math.min(1, Math.max(0, sx - x0))
      const o = (dy * destWidth + dx) * 4
      const a = (y0 * sourceWidth + x0) * 4
      const b = (y0 * sourceWidth + x1) * 4
      const c = (y1 * sourceWidth + x0) * 4
      const d = (y1 * sourceWidth + x1) * 4
      for (let channel = 0; channel < 3; channel++) {
        const top = data[a + channel] * (1 - wx) + data[b + channel] * wx
        const bottom = data[c + channel] * (1 - wx) + data[d + channel] * wx
        dest[o + channel] = Math.round(top * (1 - wy) + bottom * wy)
      }
      dest[o + 3] = 255
    }
  }
  return { width: destWidth, height: destHeight, data: dest }
}

function rotate90Clockwise(source) {
  const { width, height, data } = source
  const out = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = height - 1 - y
      const ny = x
      const si = (y * width + x) * 4
      const di = (ny * height + nx) * 4
      out[di] = data[si]
      out[di + 1] = data[si + 1]
      out[di + 2] = data[si + 2]
      out[di + 3] = 255
    }
  }
  return { width: height, height: width, data: out }
}

function rotate(source, degrees) {
  let current = source
  const steps = ((degrees / 90) % 4 + 4) % 4
  for (let i = 0; i < steps; i++) current = rotate90Clockwise(current)
  return current
}

/**
 * Produce the four clockwise views of the central label crop.
 * Non-JPEG images are passed through unchanged in one variant; the caller
 * uses a simpler prompt for those.
 */
export function prepareImageVariants(bytes, name = 'label.jpg') {
  const mediaType = mediaTypeOf(bytes)
  const displayName = path.basename(name)
  if (mediaType === undefined) throw new Error('不支持的图片格式（支持 JPEG、PNG、WebP、GIF）')
  if (mediaType !== 'image/jpeg') {
    return {
      sourceWidth: undefined,
      sourceHeight: undefined,
      crop: undefined,
      variants: [{ rotation: 0, data: bytes, mediaType, name: displayName }],
      cropped: false,
    }
  }
  let decoded
  try {
    decoded = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 512 })
  } catch (error) {
    throw new Error(`JPEG 解码失败：${error.message}`)
  }
  if (!decoded?.width || !decoded?.height) throw new Error('JPEG 尺寸无效')
  const crop = cropBounds(decoded.width, decoded.height)
  const central = cropAndScale(decoded, crop)
  const variants = []
  for (const rotation of ROTATIONS) {
    const view = rotate(central, rotation)
    const encoded = jpeg.encode({ data: view.data, width: view.width, height: view.height }, 92)
    variants.push({
      rotation,
      data: encoded.data,
      mediaType: 'image/jpeg',
      name: `${displayName.replace(/\.[^.]+$/, '')}-crop-rot${rotation}.jpg`,
    })
  }
  return {
    sourceWidth: decoded.width,
    sourceHeight: decoded.height,
    crop: { x: crop.x, y: crop.y, width: crop.width, height: crop.height },
    variants,
    cropped: true,
  }
}

export function imageMediaType(bytes) {
  return mediaTypeOf(Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes))
}


/**
 * Crop the hand-labelled region located by the general vision model. The bbox
 * is the model's normalized [x1,y1,x2,y2] in 0..1000 coordinates for the
 * selected rotated view. A generous padding keeps edge digits inside the crop;
 * the result is upscaled 2x by cropAndScale like the primary label crop.
 */
export function cropLabelVariant(variant, bbox, options = {}) {
  if (!variant?.data) return undefined
  const mediaType = mediaTypeOf(Buffer.isBuffer(variant.data) ? variant.data : Buffer.from(variant.data))
  if (mediaType !== 'image/jpeg') return undefined
  if (!Array.isArray(bbox) || bbox.length !== 4) return undefined
  const values = bbox.map(Number)
  if (!values.every(Number.isFinite)) return undefined
  let [x1, y1, x2, y2] = values
  if (x2 <= x1 || y2 <= y1) return undefined
  x1 = Math.max(0, Math.min(1000, x1))
  y1 = Math.max(0, Math.min(1000, y1))
  x2 = Math.max(0, Math.min(1000, x2))
  y2 = Math.max(0, Math.min(1000, y2))
  if (x2 <= x1 || y2 <= y1) return undefined
  const padding = Number.isFinite(options.padding) ? Math.max(0, options.padding) : 0.2
  const padX = (x2 - x1) * padding
  const padY = (y2 - y1) * padding
  x1 = Math.max(0, x1 - padX)
  y1 = Math.max(0, y1 - padY)
  x2 = Math.min(1000, x2 + padX)
  y2 = Math.min(1000, y2 + padY)
  let decoded
  try {
    decoded = jpeg.decode(variant.data, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 512 })
  } catch {
    return undefined
  }
  if (!decoded?.width || !decoded?.height) return undefined
  const crop = {
    x: Math.floor(decoded.width * x1 / 1000),
    y: Math.floor(decoded.height * y1 / 1000),
    width: Math.max(1, Math.ceil(decoded.width * (x2 - x1) / 1000)),
    height: Math.max(1, Math.ceil(decoded.height * (y2 - y1) / 1000)),
  }
  crop.width = Math.min(crop.width, decoded.width - crop.x)
  crop.height = Math.min(crop.height, decoded.height - crop.y)
  if (crop.width < 1 || crop.height < 1) return undefined
  const cropped = cropAndScale(decoded, crop)
  const encoded = jpeg.encode({ data: cropped.data, width: cropped.width, height: cropped.height }, 92)
  return {
    rotation: Number(variant.rotation) || 0,
    data: encoded.data,
    mediaType: 'image/jpeg',
    name: `${path.basename(variant.name || 'label.jpg').replace(/\.[^.]+$/, '')}-label.jpg`,
  }
}
