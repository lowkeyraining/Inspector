// เทสตัวเรียก backend ของหน้า Station — header, รูปแบบคำขอ และการแปลงข้อผิดพลาดเป็นข้อความภาษาไทย

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiRequestError,
  SERVER_DOWN_MESSAGE,
  createStation,
  deleteStation,
  imageUrl,
  listStations,
  predict,
  startTraining,
  uploadImage,
} from '../lib/stationApi'

function reply(status: number, body: unknown) {
  return Promise.resolve(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

describe('stationApi', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('ส่งชื่อผู้ใช้ใน header X-Actor แบบ encode (header ต้องเป็น ASCII)', async () => {
    fetchMock.mockReturnValue(reply(200, []))
    await listStations()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/stations')
    expect(init.headers['X-Actor']).toBe('Washi%20Cloud')
  })

  it('สร้าง Station: POST JSON ตามที่กรอก', async () => {
    fetchMock.mockReturnValue(reply(201, { id: '5' }))
    await createStation({ process: 'บรรจุ', cameraId: 'cam-01', cycleTime: 3, tolerance: 0.4 })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/stations')
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual({ process: 'บรรจุ', cameraId: 'cam-01', cycleTime: 3, tolerance: 0.4 })
  })

  it('ข้อผิดพลาดจาก backend: ใช้ข้อความ detail ภาษาไทยและเก็บสถานะ HTTP', async () => {
    fetchMock.mockReturnValue(reply(409, { detail: 'Station 01 กำลังเปิดใช้งานระบบตรวจจับภาพสดอยู่' }))
    const err = await deleteStation('1').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiRequestError)
    expect((err as ApiRequestError).message).toBe('Station 01 กำลังเปิดใช้งานระบบตรวจจับภาพสดอยู่')
    expect((err as ApiRequestError).status).toBe(409)
  })

  it('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ / proxy รายงาน 5xx แบบไม่ใช่ JSON -> ข้อความ backend ไม่ทำงาน', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const down = await listStations().catch((e: unknown) => e)
    expect((down as ApiRequestError).message).toBe(SERVER_DOWN_MESSAGE)
    expect((down as ApiRequestError).status).toBe(0)

    fetchMock.mockReturnValue(reply(500, 'proxy error'))
    const proxy = await listStations().catch((e: unknown) => e)
    expect((proxy as ApiRequestError).message).toBe(SERVER_DOWN_MESSAGE)

    fetchMock.mockReturnValue(reply(404, 'not found'))
    const missing = await listStations().catch((e: unknown) => e)
    expect((missing as ApiRequestError).message).toBe('เซิร์ฟเวอร์ตอบกลับผิดปกติ (HTTP 404)')
  })

  it('อัปโหลดรูป: ส่งไฟล์เป็น raw body พร้อมชื่อไฟล์ใน query (ไม่ใช้ multipart)', async () => {
    fetchMock.mockReturnValue(reply(201, { id: '9', name: 'a b.png' }))
    const file = new File(['x'], 'a b.png', { type: 'image/png' })
    await uploadImage('1', '2', file)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/stations/1/classes/2/images?filename=a%20b.png')
    expect(init.method).toBe('POST')
    expect(init.body).toBe(file)
    expect(init.headers['Content-Type']).toBe('image/png')
  })

  it('เริ่มฝึก: แปลงค่าจากฟอร์ม (ข้อความ) เป็นตัวเลข', async () => {
    fetchMock.mockReturnValue(reply(201, { id: '1' }))
    await startTraining('3', { algorithm: 'ResNet50', epochs: '20', batchSize: '8', learningRate: '0.01' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/stations/3/training')
    expect(JSON.parse(init.body)).toEqual({ algorithm: 'ResNet50', epochs: 20, batchSize: 8, learningRate: 0.01 })
  })

  it('ทดสอบโมเดล: ใช้ภาพจากชุดข้อมูล (imageId) หรืออัปโหลดไฟล์เอง', async () => {
    fetchMock.mockReturnValue(reply(200, { classNames: ['a'], scores: [1] }))
    await predict('1', '7', { imageId: '12' })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/stations/1/models/7/predict?imageId=12')
    expect(fetchMock.mock.calls[0][1].body).toBeUndefined()

    const file = new File(['x'], 'shot.jpg', { type: 'image/jpeg' })
    await predict('1', '7', { file })
    expect(fetchMock.mock.calls[1][0]).toBe('/api/stations/1/models/7/predict')
    expect(fetchMock.mock.calls[1][1].body).toBe(file)
  })

  it('URL รูปในชุดข้อมูลใช้กับ <img src> ได้', () => {
    expect(imageUrl('1', '30')).toBe('/api/stations/1/images/30')
  })
})
