// state ของ Station ทั้งหมด — โหลดจาก backend และอัปเดตหลังทุกการแก้ไข

import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './stationApi'
import type { CameraOption, StationDraft, StationEdit, StationRecord } from './stationData'

export type LoadStatus = 'loading' | 'ready' | 'error'

export function useStations() {
  const [stations, setStations] = useState<StationRecord[]>([])
  const [cameras, setCameras] = useState<CameraOption[]>([])
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  /** โหลดรายการ Station (และทะเบียนกล้อง) ใหม่จาก backend */
  const reload = useCallback(async () => {
    try {
      const [list, cams] = await Promise.all([api.listStations(), api.listCameras()])
      if (!mounted.current) return
      setStations(list)
      setCameras(cams)
      setStatus('ready')
      setError(null)
    } catch (e) {
      if (!mounted.current) return
      setError(api.errorMessage(e))
      setStatus((prev) => (prev === 'ready' ? prev : 'error'))
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  /** แทนที่ Station ตัวเดียวใน state ด้วยข้อมูลล่าสุดจาก backend */
  const replace = useCallback((record: StationRecord) => {
    setStations((prev) => prev.map((s) => (s.id === record.id ? record : s)))
  }, [])

  const createStation = useCallback(async (draft: StationDraft) => {
    const record = await api.createStation(draft)
    if (mounted.current) {
      setStations((prev) => [...prev, record].sort((a, b) => a.order - b.order))
    }
    return record
  }, [])

  const updateStation = useCallback(
    async (id: string, edit: StationEdit) => {
      const record = await api.updateStation(id, edit)
      if (mounted.current) replace(record)
      return record
    },
    [replace],
  )

  const removeStation = useCallback(async (id: string) => {
    await api.deleteStation(id)
    if (mounted.current) setStations((prev) => prev.filter((s) => s.id !== id))
  }, [])

  const activateModel = useCallback(
    async (id: string, modelId: string) => {
      const record = await api.activateModel(id, modelId)
      if (mounted.current) replace(record)
      return record
    },
    [replace],
  )

  const setStationActive = useCallback(
    async (id: string, isActive: boolean) => {
      const record = await api.setStationActive(id, isActive)
      if (mounted.current) replace(record)
      return record
    },
    [replace],
  )

  return {
    stations,
    cameras,
    status,
    error,
    reload,
    createStation,
    updateStation,
    removeStation,
    activateModel,
    setStationActive,
  }
}
