// โมดัลเปลี่ยนโมเดล — เลือกจากรุ่นที่เคยเทรนไว้ หรือไปสร้างและเทรนรุ่นใหม่

import { useState } from 'react'
import { percent } from '../../lib/format'
import { errorMessage } from '../../lib/stationApi'
import { type StationRecord } from '../../lib/stationData'
import { btn, changeModel as s } from '../../lib/stationStyles'
import { Modal } from './ui'

type Props = {
  station: StationRecord
  /** สลับโมเดลที่ backend — โยนข้อผิดพลาดถ้าสลับไม่ได้ (เช่น ไฟล์ Weight ไม่สมบูรณ์) */
  onConfirm: (modelId: string) => Promise<void>
  onTrainNew: () => void
  onClose: () => void
}

export default function ChangeModelModal({ station, onConfirm, onTrainNew, onClose }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(station.activeModelId)
  const models = [...station.models].sort((a, b) => b.version - a.version)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const unchanged = selectedId === null || selectedId === station.activeModelId

  async function confirm() {
    if (!selectedId) return
    setBusy(true)
    try {
      await onConfirm(selectedId)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="เปลี่ยนโมเดล" size="md" onClose={onClose}>
      {models.length === 0 ? (
        <p className={s.empty}>ยังไม่มีโมเดลที่เคยฝึกไว้สำหรับ Station นี้</p>
      ) : (
        <ul className={s.list} role="radiogroup" aria-label="เลือกรุ่นโมเดล">
          {models.map((m) => {
            const selected = m.id === selectedId
            return (
              <li key={m.id}>
                <label className={selected ? s.optionSelected : s.option}>
                  <input
                    type="radio"
                    name="model"
                    value={m.id}
                    checked={selected}
                    className={s.radio}
                    onChange={() => {
                      setSelectedId(m.id)
                      setError(null)
                    }}
                  />
                  <span className={selected ? s.dotSelected : s.dot} aria-hidden="true" />
                  <span className={s.optionText}>
                    <span className={s.optionName}>{m.name}</span>
                    <span className={s.optionMeta}>
                      {m.classCount} คลาส · Accuracy {percent(m.accuracy)}
                    </span>
                  </span>
                  {m.id === station.activeModelId && <span className={s.activeBadge}>ใช้งานอยู่</span>}
                </label>
              </li>
            )
          })}
        </ul>
      )}

      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}

      <div className={s.newBox}>
        <p className={s.newTitle}>ไม่มี Model ที่ต้องการ?</p>
        <p className={s.newText}>
          สร้าง Model ใหม่แยกจากของเดิม แล้วประเมินผลก่อนนำไปใช้กับ Station
        </p>
        <button type="button" className={s.newButton} onClick={onTrainNew}>
          + สร้างและเทรน Model ใหม่
        </button>
      </div>

      <div className={s.actions}>
        <button type="button" className={btn.ghost} onClick={onClose}>
          ยกเลิก
        </button>
        <button
          type="button"
          className={btn.primary}
          disabled={unchanged || busy}
          onClick={() => void confirm()}
        >
          ใช้ Model นี้
        </button>
      </div>
    </Modal>
  )
}
