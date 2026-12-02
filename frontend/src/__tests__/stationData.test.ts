// เทส logic ฝั่งหน้าเว็บของหน้า Station — การตรวจฟอร์ม, คำแนะนำก่อนเทรน, ค่าพารามิเตอร์ และตัวช่วยแสดงผล
// (ตรรกะฝั่งเซิร์ฟเวอร์เทสแยกที่ backend/tests)

import { describe, expect, it } from 'vitest'
import {
  TRAINING_DEFAULTS,
  activeModel,
  buildSuggestions,
  cameraLabel,
  deleteBlockedReason,
  formatDateTime,
  isImageFile,
  normalizeTrainingConfig,
  rejectedFilesMessage,
  validateClassName,
  validateCycle,
  validateLearningRate,
  validatePositiveInt,
  validateRequired,
  validateTolerance,
  type ModelVersion,
  type StationRecord,
} from '../lib/stationData'

function model(id: string): ModelVersion {
  return {
    id,
    version: Number(id),
    name: `Vision Model v${id}`,
    trainedAt: '2026-07-03T14:20:00',
    algorithm: 'YOLOv8',
    classCount: 3,
    classNames: ['a', 'b', 'c'],
    sampleCount: 100,
    epochs: 10,
    accuracy: 0.9,
    loss: 0.1,
    curve: [0.9],
    batchSize: 16,
    learningRate: 0.001,
    weightOk: true,
    confirmed: true,
  }
}

function station(over: Partial<StationRecord> = {}): StationRecord {
  return {
    id: '1',
    order: 1,
    name: 'Station 01',
    process: 'ขึ้นรูป',
    cameraId: 'cam-01',
    isActive: false,
    cycleTime: 2.1,
    tolerance: 0.3,
    models: [model('1'), model('2')],
    activeModelId: '2',
    activity: [],
    ...over,
  }
}

describe('UC1/UC2: การตรวจฟอร์ม Station', () => {
  it('Cycle Time เป็น 0 หรือติดลบ ต้องไม่ผ่านและแจ้งให้ป้อนค่าตัวเลขที่ถูกต้อง', () => {
    expect(validateCycle('')).toBeDefined()
    expect(validateCycle('abc')).toContain('ตัวเลขที่ถูกต้อง')
    expect(validateCycle('0')).toContain('ตัวเลขที่ถูกต้อง')
    expect(validateCycle('-1.5')).toContain('ตัวเลขที่ถูกต้อง')
    expect(validateCycle('3.0')).toBeUndefined()
  })

  it('ช่วงที่ยอมรับได้ห้ามว่างหรือติดลบ แต่เป็น 0 ได้', () => {
    expect(validateTolerance('')).toBeDefined()
    expect(validateTolerance('-0.1')).toBeDefined()
    expect(validateTolerance('0')).toBeUndefined()
    expect(validateTolerance('0.4')).toBeUndefined()
  })

  it('ช่องบังคับกรอกห้ามว่าง', () => {
    expect(validateRequired('  ', 'ชื่อขั้นตอน')).toBe('กรุณากรอกชื่อขั้นตอน')
    expect(validateRequired('บรรจุ', 'ชื่อขั้นตอน')).toBeUndefined()
  })
})

describe('UC3: ลบ Station', () => {
  it('Station ที่กำลังเปิดใช้งานตรวจจับอยู่ห้ามลบ', () => {
    expect(deleteBlockedReason(station({ isActive: true }))).toContain('กำลังเปิดใช้งานระบบตรวจจับภาพสดอยู่')
    expect(deleteBlockedReason(station({ isActive: false }))).toBeNull()
  })
})

describe('UC4: ชุดข้อมูลภาพและคลาส', () => {
  it('ชื่อคลาสต้องไม่ว่างและไม่ซ้ำ (ไม่สนตัวพิมพ์เล็ก/ใหญ่)', () => {
    expect(validateClassName('   ', ['Normal'])).toBe('กรุณากรอกชื่อคลาส')
    expect(validateClassName('normal', ['Normal'])).toBe('ชื่อคลาสนี้ถูกใช้แล้ว')
    expect(validateClassName(' Crack ', ['Normal'])).toBeUndefined()
  })

  it('รับเฉพาะไฟล์รูปภาพ ปฏิเสธไฟล์อื่นพร้อมข้อความเตือนรูปแบบไฟล์', () => {
    expect(isImageFile({ name: 'a.jpg', type: 'image/jpeg' })).toBe(true)
    expect(isImageFile({ name: 'a.PNG', type: '' })).toBe(true)
    expect(isImageFile({ name: 'a.pdf', type: 'application/pdf' })).toBe(false)
    expect(isImageFile({ name: 'notes.txt', type: '' })).toBe(false)
    expect(rejectedFilesMessage(2)).toContain('รูปแบบไฟล์ไม่ถูกต้อง')
  })

  it('ภาพรวมทุกคลาสน้อยกว่า 1,500 ภาพ แนะนำให้เพิ่มภาพ; ตั้งแต่ 1,500 ไม่ต้องเตือน', () => {
    const few = buildSuggestions(593)
    expect(few).toHaveLength(1)
    expect(few[0].detail).toContain('1,500–2,000')
    expect(few[0].detail).toContain('593')
    expect(buildSuggestions(0)).toHaveLength(1)
    expect(buildSuggestions(1500)).toHaveLength(0)
    expect(buildSuggestions(2300)).toHaveLength(0)
  })
})

describe('UC5: พารามิเตอร์การฝึก', () => {
  it('ตรวจ epochs/batch เป็นจำนวนเต็มบวกไม่เกินเพดาน และ learning rate อยู่ในช่วง (0, 1]', () => {
    expect(validatePositiveInt(TRAINING_DEFAULTS.epochs, 'Epochs', 500)).toBeUndefined()
    expect(validatePositiveInt('0', 'Epochs', 500)).toBe('Epochs ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป')
    expect(validatePositiveInt('1.5', 'Epochs', 500)).toBeDefined()
    expect(validatePositiveInt('501', 'Epochs', 500)).toBe('Epochs ต้องไม่เกิน 500')
    expect(validateLearningRate('0')).toBeDefined()
    expect(validateLearningRate('2')).toBeDefined()
    expect(validateLearningRate('0.001')).toBeUndefined()
  })

  it('ค่านอกขอบเขต (เช่น ติดลบ) ถูกรีเซ็ตเป็นค่ามาตรฐานและบอกว่าช่องไหน', () => {
    const out = normalizeTrainingConfig({ algorithm: 'ResNet50', epochs: '-5', batchSize: '32', learningRate: '0' })
    expect(out.resetLabels).toEqual(['Epochs', 'Learning Rate'])
    expect(out.config).toEqual({ algorithm: 'ResNet50', epochs: '50', batchSize: '32', learningRate: '0.001' })
  })

  it('ค่าที่ถูกต้องไม่ถูกแก้', () => {
    const cfg = { algorithm: 'YOLOv8' as const, epochs: '50', batchSize: '16', learningRate: '0.001' }
    const out = normalizeTrainingConfig(cfg)
    expect(out.resetLabels).toHaveLength(0)
    expect(out.config).toEqual(cfg)
  })
})

describe('ตัวช่วยแสดงผล', () => {
  it('หาโมเดลที่ใช้งานอยู่ และ Station ที่ยังไม่มีโมเดลที่ใช้งานคืน undefined', () => {
    expect(activeModel(station())?.name).toBe('Vision Model v2')
    expect(activeModel(station({ activeModelId: null }))).toBeUndefined()
  })

  it('ชื่อกล้อง: ไม่พบในรายการให้แสดงรหัสแทน', () => {
    const cams = [{ id: 'cam-01', label: 'Camera 01 - PC-LINE-01' }]
    expect(cameraLabel(cams, 'cam-01')).toBe('Camera 01 - PC-LINE-01')
    expect(cameraLabel(cams, 'cam-99')).toBe('cam-99')
  })

  it('ฟอร์แมตวันเวลาเป็น "3 ก.ค. 14:20"', () => {
    expect(formatDateTime('2026-07-03T14:20:00')).toBe('3 ก.ค. 14:20')
    expect(formatDateTime('ไม่ใช่วันที่')).toBe('-')
  })
})
