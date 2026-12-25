import sharp from 'sharp'
import { mkdir, writeFile } from 'node:fs/promises'

const gauge = `
  <g transform="translate(6 6) scale(0.8125)">
    <circle cx="32" cy="34" r="19" fill="none" stroke="#1e293b" stroke-width="5.5" />
    <path d="M 20.6 43.4 A 16 16 0 1 1 43.4 43.4" fill="none" stroke="url(#g)" stroke-width="5" stroke-linecap="round" />
    <path d="M 25 37.2 L 37.2 26.2" fill="none" stroke="#f8fafc" stroke-width="3.2" stroke-linecap="round" />
    <circle cx="32" cy="34" r="3.8" fill="#f8fafc" />
    <circle cx="32" cy="34" r="1.6" fill="#0a0d11" />
    <path d="M 20.5 47.5 H 43.5" stroke="#334155" stroke-width="2.6" stroke-linecap="round" />
  </g>`

const svg = (size, padding = 0, rounded = true) => {
  const inner = size - padding * 2
  const scale = inner / 64
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" gradientUnits="userSpaceOnUse" x1="16" y1="46" x2="48" y2="20">
      <stop offset="0" stop-color="#f59e0b" />
      <stop offset="1" stop-color="#fde68a" />
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${rounded ? Math.round(size * 0.22) : 0}" fill="#0a0d11" />
  <g transform="translate(${padding} ${padding}) scale(${scale})">${gauge}</g>
</svg>`
}

await mkdir('public/icons', { recursive: true })
await writeFile('public/favicon.svg', svg(64))
await sharp(Buffer.from(svg(192))).png().toFile('public/icons/icon-192.png')
await sharp(Buffer.from(svg(512))).png().toFile('public/icons/icon-512.png')
await sharp(Buffer.from(svg(512, 0, false))).png().toFile('public/icons/maskable-512.png')
await sharp(Buffer.from(svg(180))).png().toFile('public/apple-touch-icon.png')
console.log('icons generated')
