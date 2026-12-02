// endpoint ของกล้อง — /health และ URL ของ MJPEG stream
// เรียก backend โดยตรง ไม่ผ่าน /api proxy (เพราะ /health, /stream อยู่บน FastAPI app หลัก ไม่ใช่ station app)

import type { Health } from './types'

const CAMERA_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? 'http://127.0.0.1:8000'

/** GET /health — สถานะกล้อง, FPS และวัตถุที่ตรวจเจอล่าสุด */
export async function getHealth(): Promise<Health> {
  const res = await fetch(`${CAMERA_BASE}/health`)
  if (!res.ok) {
    throw new Error(`/health ตอบกลับ ${res.status} ${res.statusText}`)
  }
  return res.json() as Promise<Health>
}

/**
 * URL ของ MJPEG stream ใช้เป็น src ของ ภาพ ไม่ต้อง fetch เอง
 * รับ path มาจาก CameraConfig.streamPath เพื่อรองรับหลายกล้อง
 */
export function getStreamUrl(streamPath = '/stream'): string {
  return `${CAMERA_BASE}${streamPath}`
}
