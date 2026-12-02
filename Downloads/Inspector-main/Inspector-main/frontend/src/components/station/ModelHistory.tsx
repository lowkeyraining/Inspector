// ประวัติและข้อมูลการเทรนโมเดลของ Station (ภาพ 21) — ตารางรุ่นที่เคยฝึกทั้งหมด และสลับไปใช้รุ่นก่อนหน้าได้

import { useState } from 'react'
import { percent } from '../../lib/format'
import { errorMessage } from '../../lib/stationApi'
import { formatDateTime, type StationRecord } from '../../lib/stationData'
import { btn, modelHistory as s } from '../../lib/stationStyles'
import EmptyState from '../EmptyState'

type Props = {
  station: StationRecord
  onBack: () => void
  /** สลับโมเดลที่ backend — โยนข้อผิดพลาดถ้าสลับไม่ได้ (เช่น ไฟล์ Weight ไม่สมบูรณ์) */
  onActivate: (modelId: string) => Promise<void>
  onTrainNew: () => void
}

export default function ModelHistory({ station, onBack, onActivate, onTrainNew }: Props) {
  const [error, setError] = useState<string | null>(null)
  const models = [...station.models].sort((a, b) => b.version - a.version)

  async function activate(modelId: string) {
    try {
      await onActivate(modelId)
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className={s.wrap}>
      <button type="button" className={s.back} onClick={onBack}>
        ← กลับไปหน้าก่อนหน้า
      </button>

      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}

      {models.length === 0 ? (
        <EmptyState
          title="ยังไม่มีประวัติโมเดล"
          description="Station นี้ยังไม่เคยฝึกโมเดล เริ่มฝึกรุ่นแรกได้เลย"
          action={{ label: '+ เทรนโมเดลใหม่', onClick: onTrainNew }}
        />
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr className={s.headRow}>
                <th scope="col" className={s.th}>
                  วันที่ฝึก
                </th>
                <th scope="col" className={s.th}>
                  อัลกอริทึม
                </th>
                <th scope="col" className={s.th}>
                  จำนวนคลาส
                </th>
                <th scope="col" className={s.th}>
                  จำนวนตัวอย่าง
                </th>
                <th scope="col" className={s.th}>
                  Epochs
                </th>
                <th scope="col" className={s.th}>
                  Accuracy
                </th>
                <th scope="col" className={s.th}>
                  Loss
                </th>
                <th scope="col" className={s.th}>
                  สถานะ
                </th>
                <th scope="col" className={s.thRight}>
                  การจัดการ
                </th>
              </tr>
            </thead>
            <tbody className={s.body}>
              {models.map((m) => {
                const isActive = m.id === station.activeModelId
                return (
                  <tr key={m.id} className={s.row} aria-label={m.name}>
                    <td className={s.tdStrong}>{formatDateTime(m.trainedAt)}</td>
                    <td className={s.tdStrong}>{m.algorithm}</td>
                    <td className={s.td}>{m.classCount}</td>
                    <td className={s.td}>{m.sampleCount}</td>
                    <td className={s.td}>{m.epochs}</td>
                    <td className={s.tdAccuracy}>{percent(m.accuracy)}</td>
                    <td className={s.td}>{m.loss.toFixed(3)}</td>
                    <td className={s.td}>
                      <span className={isActive ? s.activeBadge : s.archivedBadge}>
                        {isActive ? 'ใช้งานอยู่' : 'เก็บถาวร'}
                      </span>
                    </td>
                    <td className={s.tdRight}>
                      {isActive ? (
                        <span className={s.dash} aria-label="กำลังใช้งานอยู่">
                          —
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={btn.link}
                          aria-label={`ใช้งาน ${m.name}`}
                          onClick={() => void activate(m.id)}
                        >
                          ใช้งานโมเดลนี้
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
