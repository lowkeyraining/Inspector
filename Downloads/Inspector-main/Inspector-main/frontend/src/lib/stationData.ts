// ชนิดข้อมูล ค่าคงที่ และฟังก์ชันตรวจข้อมูลของหน้า Station
// ข้อมูลจริงมาจาก backend (ดู stationApi.ts) — ไฟล์นี้เป็น pure function ทั้งหมด เพื่อให้เทสง่าย

/** ชื่อผู้ใช้ที่ส่งไปกับทุกคำขอ (header X-Actor) เพื่อบันทึกใน log กิจกรรม — ตรงกับผู้ใช้ที่ NavBar แสดง */
export const ACTOR = 'Washi Cloud'

export const ALGORITHMS = [
  'YOLOv8',
  'YOLOv5',
  'Faster R-CNN',
  'EfficientDet',
  'ResNet50',
] as const
export type Algorithm = (typeof ALGORITHMS)[number]

/** ชื่อที่แสดงใน dropdown เมื่อยังโหลดรายการจาก backend ไม่ได้ (ภาพ 20: "YOLOv8 (Object Detection)") */
export const ALGORITHM_LABELS: Record<Algorithm, string> = {
  YOLOv8: 'YOLOv8 (Object Detection)',
  YOLOv5: 'YOLOv5 (Object Detection)',
  'Faster R-CNN': 'Faster R-CNN (Object Detection)',
  EfficientDet: 'EfficientDet (Object Detection)',
  ResNet50: 'ResNet50 (Classification)',
}

export type TrainingConfig = {
  algorithm: Algorithm
  epochs: string
  batchSize: string
  learningRate: string
}

/** ค่ามาตรฐาน (Default) ของฟอร์มเทรน — เก็บเป็นข้อความเพราะผูกกับ input */
export const TRAINING_DEFAULTS: TrainingConfig = {
  algorithm: 'YOLOv8',
  epochs: '50',
  batchSize: '16',
  learningRate: '0.001',
}

export const MAX_EPOCHS = 500
export const MAX_BATCH_SIZE = 512

/** UC4: ภาพรวมทุกคลาสน้อยกว่า 1,500–2,000 ภาพ ให้แนะนำเพิ่มภาพ */
export const RECOMMENDED_IMAGES_MIN = 1500
export const RECOMMENDED_IMAGES_MAX = 2000

// ---------- ชนิดข้อมูลที่ backend ส่งมา ----------

export type CameraOption = { id: string; label: string; status?: string }

export type AlgorithmInfo = {
  name: Algorithm
  label: string
  /** ฝึกจริงได้หรือไม่ (backend บอกพร้อมเหตุผลถ้าไม่ได้) */
  supported: boolean
  reason: string | null
}

export type ModelVersion = {
  id: string
  version: number
  name: string
  /** ISO string */
  trainedAt: string
  algorithm: Algorithm
  classCount: number
  classNames: string[]
  sampleCount: number
  epochs: number
  /** 0–1 */
  accuracy: number
  loss: number
  /** accuracy รายตาม epoch (0–1) */
  curve: number[]
  batchSize: number
  learningRate: number
  /** ไฟล์ Weight ยังอยู่และขนาดตรง — ไม่สมบูรณ์จะสลับใช้งานไม่ได้ (UC6 ข้อ 5) */
  weightOk: boolean
  /** เคยกดยืนยันเปิดใช้งานแล้ว — ผลฝึกที่ยังไม่ยืนยันจะแสดงต่อในหน้าฝึกโมเดลเมื่อเปิดกลับมา */
  confirmed: boolean
}

export type ActivityKind = 'model' | 'config' | 'error'

export type ActivityLog = {
  id: string
  /** ISO string */
  at: string
  kind: ActivityKind
  text: string
  actor: string
}

export type StationRecord = {
  id: string
  order: number
  /** ชื่อ Station เช่น "Station 03" */
  name: string
  /** ขั้นตอนการผลิต เช่น "เชื่อม" */
  process: string
  cameraId: string
  /** เปิดใช้งานระบบตรวจจับภาพสดอยู่หรือไม่ (is_active) — ถ้าเปิดอยู่จะลบ Station ไม่ได้ (UC3) */
  isActive: boolean
  /** เวลามาตรฐานต่อชิ้น (วินาที) */
  cycleTime: number
  /** ช่วงที่ยอมรับได้ ± วินาที */
  tolerance: number
  models: ModelVersion[]
  activeModelId: string | null
  /** เรียงใหม่สุดก่อน */
  activity: ActivityLog[]
}

/** ข้อมูลที่กรอกตอนเพิ่ม Station (ลำดับกับชื่อ Station ระบบกำหนดให้) */
export type StationDraft = Pick<StationRecord, 'process' | 'cameraId' | 'cycleTime' | 'tolerance'>
export type StationEdit = Pick<StationRecord, 'name' | 'process' | 'cameraId' | 'cycleTime' | 'tolerance'>

export type DatasetImage = { id: string; name: string }
export type DatasetClass = { id: string; name: string; sampleCount: number; images: DatasetImage[] }

export type JobStatus = 'running' | 'completed' | 'failed' | 'cancelled'
export type EpochPoint = { epoch: number; accuracy: number; loss: number }

export type TrainingJob = {
  id: string
  stationId: string
  status: JobStatus
  algorithm: Algorithm
  epochs: number
  batchSize: number
  learningRate: number
  epoch: number
  history: EpochPoint[]
  error: string | null
  /** โมเดลรุ่นที่ได้เมื่อฝึกสำเร็จ (ยังไม่เปิดใช้งานจนกว่าจะกดยืนยัน) */
  versionId: string | null
  startedAt: string
  finishedAt: string | null
}

export type Prediction = { classNames: string[]; scores: number[] }

// ---------- ตัวช่วยทั่วไป ----------

const THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
]

/** "2026-07-03T07:20:00Z" -> "3 ก.ค. 14:20" (แสดงตามเวลาท้องถิ่นของเครื่อง) */
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getDate()} ${THAI_MONTHS[d.getMonth()]} ${hh}:${mm}`
}

export function activeModel(station: StationRecord): ModelVersion | undefined {
  return station.models.find((m) => m.id === station.activeModelId)
}

export function cameraLabel(cameras: CameraOption[], id: string): string {
  return cameras.find((c) => c.id === id)?.label ?? id
}

/** UC3: Station ที่กำลังเปิดใช้งานตรวจจับภาพสดอยู่ห้ามลบ (backend ตรวจซ้ำอีกชั้น) */
export function deleteBlockedReason(station: StationRecord): string | null {
  return station.isActive
    ? `${station.name} กำลังเปิดใช้งานระบบตรวจจับภาพสดอยู่ ไม่สามารถลบได้จนกว่าจะปิดการทำงานของ Station นี้`
    : null
}

// ---------- การตรวจฟอร์ม ----------

/** ข้อความว่าง/ไม่ใช่ตัวเลข -> NaN */
export function parseNumber(text: string): number {
  const t = text.trim()
  if (t === '') return NaN
  return Number(t)
}

export function validateRequired(text: string, label: string): string | undefined {
  return text.trim() === '' ? `กรุณากรอก${label}` : undefined
}

/** UC1/UC2: Cycle Time เป็น 0 หรือติดลบ ต้องไม่ให้บันทึกและแจ้งให้ป้อนค่าตัวเลขที่ถูกต้อง */
export function validateCycle(text: string): string | undefined {
  if (text.trim() === '') return 'กรุณากรอกเวลามาตรฐาน'
  const n = parseNumber(text)
  if (!Number.isFinite(n)) return 'กรุณาป้อนค่าตัวเลขที่ถูกต้อง'
  if (n <= 0) return 'กรุณาป้อนค่าตัวเลขที่ถูกต้อง (เวลามาตรฐานต้องมากกว่า 0 วินาที)'
  return undefined
}

export function validateTolerance(text: string): string | undefined {
  if (text.trim() === '') return 'กรุณากรอกช่วงที่ยอมรับได้'
  const n = parseNumber(text)
  if (!Number.isFinite(n)) return 'กรุณากรอกเป็นตัวเลข'
  if (n < 0) return 'ช่วงที่ยอมรับได้ต้องไม่ติดลบ'
  return undefined
}

/** ชื่อคลาสต้องไม่ว่างและไม่ซ้ำ (ไม่สนตัวพิมพ์เล็ก/ใหญ่) */
export function validateClassName(name: string, existing: string[]): string | undefined {
  const t = name.trim()
  if (t === '') return 'กรุณากรอกชื่อคลาส'
  if (existing.some((e) => e.trim().toLowerCase() === t.toLowerCase())) {
    return 'ชื่อคลาสนี้ถูกใช้แล้ว'
  }
  return undefined
}

/** ค่าเทรนต้องเป็นจำนวนเต็มบวก (epochs, batch size) */
export function validatePositiveInt(text: string, label: string, max: number): string | undefined {
  const n = parseNumber(text)
  if (!Number.isInteger(n) || n < 1) return `${label} ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป`
  if (n > max) return `${label} ต้องไม่เกิน ${max}`
  return undefined
}

export function validateLearningRate(text: string): string | undefined {
  const n = parseNumber(text)
  if (!Number.isFinite(n) || n <= 0) return 'Learning Rate ต้องมากกว่า 0'
  if (n > 1) return 'Learning Rate ต้องไม่เกิน 1'
  return undefined
}

// ---------- ไฟล์ภาพ / Suggestion / ค่าการเทรน ----------

const IMAGE_EXTENSIONS = /\.(jpe?g|png|bmp|gif|webp|tiff?)$/i

/** UC4 exception 2: รับเฉพาะไฟล์รูปภาพ (backend ตรวจเนื้อไฟล์ซ้ำอีกชั้น) */
export function isImageFile(file: { name: string; type: string }): boolean {
  if (file.type) return file.type.startsWith('image/')
  return IMAGE_EXTENSIONS.test(file.name)
}

export function rejectedFilesMessage(count: number): string {
  return `รูปแบบไฟล์ไม่ถูกต้อง: ปฏิเสธ ${count} ไฟล์ (รองรับเฉพาะไฟล์รูปภาพ เช่น JPG, PNG)`
}

export type Suggestion = { title: string; detail: string }

/** UC4 exception 3: ภาพรวมทุกคลาสน้อยกว่า 1,500–2,000 ภาพ ให้แนะนำเพิ่มจำนวนภาพ */
export function buildSuggestions(totalImages: number): Suggestion[] {
  if (totalImages >= RECOMMENDED_IMAGES_MIN) return []
  const min = RECOMMENDED_IMAGES_MIN.toLocaleString('en-US')
  const max = RECOMMENDED_IMAGES_MAX.toLocaleString('en-US')
  return [
    {
      title: 'จำนวนภาพยังน้อย',
      detail: `ภาพรวมทุกคลาสมี ${totalImages.toLocaleString('en-US')} ภาพ น้อยกว่าที่แนะนำ (${min}–${max} ภาพ) แนะนำให้เพิ่มจำนวนภาพเพื่อให้โมเดลแม่นยำขึ้น`,
    },
  ]
}

export type NormalizedConfig = {
  config: TrainingConfig
  /** ชื่อช่องที่ค่าไม่อยู่ในขอบเขตและถูกรีเซ็ตกลับเป็นค่ามาตรฐาน */
  resetLabels: string[]
}

/**
 * UC5 exception: ค่า Epochs / Batch Size / Learning Rate ไม่อยู่ในขอบเขตที่รองรับ (เช่น ติดลบ)
 * ให้แจ้งเตือนและรีเซ็ตช่องนั้นกลับเป็นค่ามาตรฐาน (Default)
 */
export function normalizeTrainingConfig(config: TrainingConfig): NormalizedConfig {
  const resetLabels: string[] = []
  const next = { ...config }
  if (validatePositiveInt(config.epochs, 'Epochs', MAX_EPOCHS)) {
    next.epochs = TRAINING_DEFAULTS.epochs
    resetLabels.push('Epochs')
  }
  if (validatePositiveInt(config.batchSize, 'Batch Size', MAX_BATCH_SIZE)) {
    next.batchSize = TRAINING_DEFAULTS.batchSize
    resetLabels.push('Batch Size')
  }
  if (validateLearningRate(config.learningRate)) {
    next.learningRate = TRAINING_DEFAULTS.learningRate
    resetLabels.push('Learning Rate')
  }
  return { config: next, resetLabels }
}
