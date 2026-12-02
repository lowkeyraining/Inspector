// ทะเบียนกล้องในระบบ — แหล่งเดียวที่ UI ทุกจุดวนอ่าน

/**
 * ตอนนี้ backend เปิด MJPEG ไว้ที่ /stream เส้นเดียว (ดู backend/app/main.py)
 * จึงมีรายการเดียว แต่ UI ทุกส่วนวนจากลิสต์นี้แล้ว — เพิ่มกล้องได้โดยเพิ่ม object
 *
 * ขั้นต่อไปเมื่อ backend รองรับหลายกล้อง:
 *   1. เพิ่ม endpoint เช่น GET /cameras แล้วเปลี่ยนไฟล์นี้เป็น hook ที่ fetch มา
 *   2. เปลี่ยน streamPath เป็น `/cameras/${id}/stream`
 *   3. ให้ /health แยกข้อมูลรายกล้อง แล้วส่ง id เข้า useHealth()
 */

export type CameraConfig = {
  id: string
  name: string
  /** ตำแหน่งติดตั้ง ใช้แสดงใต้ชื่อกล้อง */
  location?: string
  /** path ของ MJPEG stream บน backend */
  streamPath: string
}

/**
 * ทะเบียนกล้องในระบบ — ใส่ตามจำนวนกล้องที่เชื่อมต่อได้เลย
 * streamPath ชี้ไปยัง MJPEG stream ของ backend (/stream สำหรับกล้องเดียว)
 */
export const CAMERAS: CameraConfig[] = [
  { id: 'cam-1', name: 'กล้องเว็บแคม', location: 'กล้องคอมพิวเตอร์', streamPath: '/stream' },
]

export function findCamera(id: string): CameraConfig | undefined {
  return CAMERAS.find((c) => c.id === id)
}
