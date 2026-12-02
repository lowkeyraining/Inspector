// เรียก backend ส่วน Station — ทุกฟังก์ชันโยน ApiRequestError (มีข้อความภาษาไทยจาก backend) เมื่อไม่สำเร็จ
// ใช้ base URL เดียวกับ api/client.ts (VITE_API_URL หรือ proxy /api ของ vite)

import { apiUrl } from '../api/client'
import {
  ACTOR,
  type ActivityLog,
  type AlgorithmInfo,
  type CameraOption,
  type DatasetClass,
  type DatasetImage,
  type Prediction,
  type StationDraft,
  type StationEdit,
  type StationRecord,
  type TrainingConfig,
  type TrainingJob,
} from './stationData'

export class ApiRequestError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
  }
}

export const SERVER_DOWN_MESSAGE =
  'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบว่า backend กำลังทำงาน (uvicorn app.server:app) แล้วลองอีกครั้ง'

type Init = Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit | null }

async function request<T>(path: string, init: Init = {}): Promise<T> {
  const { json, headers, body, ...rest } = init
  const finalHeaders: Record<string, string> = {
    'X-Actor': encodeURIComponent(ACTOR),
    ...(headers as Record<string, string> | undefined),
  }
  let payload: BodyInit | null | undefined = body
  if (json !== undefined) {
    finalHeaders['Content-Type'] = 'application/json'
    payload = JSON.stringify(json)
  }

  let res: Response
  try {
    res = await fetch(apiUrl(path), { ...rest, headers: finalHeaders, body: payload })
  } catch {
    throw new ApiRequestError(SERVER_DOWN_MESSAGE, 0)
  }

  if (!res.ok) {
    let detail = ''
    try {
      const data: unknown = await res.json()
      if (data && typeof data === 'object' && 'detail' in data && typeof data.detail === 'string') {
        detail = data.detail
      }
    } catch {
      // ตอบกลับไม่ใช่ JSON (เช่น proxy ของ vite รายงาน backend ไม่ตอบ)
    }
    if (!detail) {
      detail = res.status >= 500 ? SERVER_DOWN_MESSAGE : `เซิร์ฟเวอร์ตอบกลับผิดปกติ (HTTP ${res.status})`
    }
    throw new ApiRequestError(detail, res.status)
  }
  return (await res.json()) as T
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'
}

const sp = (id: string) => `/stations/${encodeURIComponent(id)}`

// ---------- อ้างอิง ----------
export const listCameras = () => request<CameraOption[]>('/cameras')
export const listAlgorithms = () => request<AlgorithmInfo[]>('/algorithms')

// ---------- Station ----------
export const listStations = () => request<StationRecord[]>('/stations')
export const getStation = (id: string) => request<StationRecord>(sp(id))
export const createStation = (draft: StationDraft) =>
  request<StationRecord>('/stations', { method: 'POST', json: draft })
export const updateStation = (id: string, edit: StationEdit) =>
  request<StationRecord>(sp(id), { method: 'PATCH', json: edit })
export const deleteStation = (id: string) => request<{ ok: true }>(sp(id), { method: 'DELETE' })
export const setStationActive = (id: string, isActive: boolean) =>
  request<StationRecord>(`${sp(id)}/active`, { method: 'POST', json: { isActive } })
export const listActivity = (id: string, limit = 200) =>
  request<ActivityLog[]>(`${sp(id)}/activity?limit=${limit}`)

// ---------- คลาสและชุดข้อมูล ----------
export const listClasses = (sid: string) => request<DatasetClass[]>(`${sp(sid)}/classes`)
export const addClass = (sid: string, name: string) =>
  request<DatasetClass>(`${sp(sid)}/classes`, { method: 'POST', json: { name } })
export const renameClass = (sid: string, cid: string, name: string) =>
  request<DatasetClass>(`${sp(sid)}/classes/${encodeURIComponent(cid)}`, { method: 'PATCH', json: { name } })
export const deleteClass = (sid: string, cid: string) =>
  request<{ ok: true }>(`${sp(sid)}/classes/${encodeURIComponent(cid)}`, { method: 'DELETE' })

/** อัปโหลดรูป 1 ไฟล์เป็น raw body (ไม่ใช้ multipart) */
export const uploadImage = (sid: string, cid: string, file: File) =>
  request<DatasetImage>(
    `${sp(sid)}/classes/${encodeURIComponent(cid)}/images?filename=${encodeURIComponent(file.name)}`,
    { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } },
  )
export const importDrive = (sid: string, cid: string, url: string) =>
  request<{ imported: number; skipped: string[] }>(
    `${sp(sid)}/classes/${encodeURIComponent(cid)}/import-drive`,
    { method: 'POST', json: { url } },
  )
export const deleteImage = (sid: string, iid: string) =>
  request<{ ok: true }>(`${sp(sid)}/images/${encodeURIComponent(iid)}`, { method: 'DELETE' })
/** URL รูปในชุดข้อมูล ใช้กับ <img src> */
export const imageUrl = (sid: string, iid: string) => apiUrl(`${sp(sid)}/images/${encodeURIComponent(iid)}`)

// ---------- เทรนและโมเดล ----------
export const getTraining = (sid: string) => request<TrainingJob | null>(`${sp(sid)}/training`)
export const startTraining = (sid: string, config: TrainingConfig) =>
  request<TrainingJob>(`${sp(sid)}/training`, {
    method: 'POST',
    json: {
      algorithm: config.algorithm,
      epochs: Number(config.epochs),
      batchSize: Number(config.batchSize),
      learningRate: Number(config.learningRate),
    },
  })
export const cancelTraining = (sid: string) =>
  request<TrainingJob>(`${sp(sid)}/training/cancel`, { method: 'POST' })
export const activateModel = (sid: string, vid: string) =>
  request<StationRecord>(`${sp(sid)}/models/${encodeURIComponent(vid)}/activate`, { method: 'POST' })

/** ทดสอบโมเดลบนภาพ: ใช้ภาพจากชุดข้อมูล (imageId) หรืออัปโหลดไฟล์ภาพมาเอง */
export const predict = (sid: string, vid: string, source: { imageId: string } | { file: File }) =>
  'imageId' in source
    ? request<Prediction>(
        `${sp(sid)}/models/${encodeURIComponent(vid)}/predict?imageId=${encodeURIComponent(source.imageId)}`,
        { method: 'POST' },
      )
    : request<Prediction>(`${sp(sid)}/models/${encodeURIComponent(vid)}/predict`, {
        method: 'POST',
        body: source.file,
        headers: { 'Content-Type': source.file.type || 'application/octet-stream' },
      })
