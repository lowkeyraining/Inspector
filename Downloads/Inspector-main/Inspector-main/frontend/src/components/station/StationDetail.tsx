// มุมมองรายละเอียด Station (ภาพ 22) — ข้อมูล Station, โมเดลที่ใช้งาน และกิจกรรมล่าสุด

import { useRef, useState } from 'react'
import { oneDecimal, percent } from '../../lib/format'
import { errorMessage, listActivity } from '../../lib/stationApi'
import {
  activeModel,
  cameraLabel,
  formatDateTime,
  type ActivityLog,
  type CameraOption,
  type StationRecord,
} from '../../lib/stationData'
import { btn, stationDetail as s } from '../../lib/stationStyles'
import ChangeModelModal from './ChangeModelModal'
import { Modal } from './ui'

type Props = {
  station: StationRecord
  cameras: CameraOption[]
  onBack: () => void
  /** เปิดป็อบอัพแก้ไข Station */
  onEdit: () => void
  /** สลับโมเดลที่ backend — โยนข้อผิดพลาดถ้าสลับไม่ได้ */
  onActivateModel: (modelId: string) => Promise<void>
  /** เปิด/ปิดการทำงานของ Station (ตรวจจับภาพสด) — โยนข้อผิดพลาดถ้าทำไม่ได้ */
  onToggleActive: (isActive: boolean) => Promise<void>
  /** เปิดโมดัลเทรนโมเดลใหม่ (ถือโดยหน้า Station) */
  onTrainNew: () => void
  onOpenHistory: () => void
}

const ACTIVITY_PREVIEW = 5

function ActivityRow({ log }: { log: ActivityLog }) {
  const dot = log.kind === 'model' ? s.dotModel : log.kind === 'error' ? s.dotError : s.dotConfig
  return (
    <li className={s.activityRow}>
      <span className={dot} aria-hidden="true" />
      <span className={log.kind === 'error' ? s.activityError : undefined}>
        {log.actor} · {log.text} — {formatDateTime(log.at)}
      </span>
    </li>
  )
}

export default function StationDetail({
  station,
  cameras,
  onBack,
  onEdit,
  onActivateModel,
  onToggleActive,
  onTrainNew,
  onOpenHistory,
}: Props) {
  const [changing, setChanging] = useState(false)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [allActivity, setAllActivity] = useState<{ logs: ActivityLog[] | null; error?: string } | null>(null)
  /** เลขคำขอล่าสุดของ "ดูประวัติทั้งหมด" — ถ้าผู้ใช้ปิดหน้าต่างระหว่างโหลด ผลที่มาทีหลังต้องไม่เปิดหน้าต่างกลับมา */
  const activityRequest = useRef(0)

  const model = activeModel(station)
  const latest = station.activity.slice(0, ACTIVITY_PREVIEW)

  async function toggle(next: boolean) {
    setStatusError(null)
    try {
      await onToggleActive(next)
    } catch (e) {
      setStatusError(errorMessage(e))
    }
  }

  async function openAllActivity() {
    const request = ++activityRequest.current
    setAllActivity({ logs: null })
    try {
      const logs = await listActivity(station.id)
      if (activityRequest.current === request) setAllActivity({ logs })
    } catch (e) {
      if (activityRequest.current === request) {
        setAllActivity({ logs: station.activity, error: errorMessage(e) })
      }
    }
  }

  function closeAllActivity() {
    activityRequest.current += 1
    setAllActivity(null)
  }

  return (
    <div className={s.wrap}>
      <nav aria-label="breadcrumb" className={s.breadcrumb}>
        <button type="button" className={s.crumbLink} onClick={onBack}>
          สถานีทั้งหมด
        </button>
        <span className={s.crumbSep} aria-hidden="true">
          /
        </span>
        <span className={s.crumbCurrent} aria-current="page">
          {station.name}
        </span>
      </nav>

      <div className={s.topGrid}>
        <section className={s.card} aria-label="ข้อมูล Station">
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>ข้อมูล Station</h2>
            <button type="button" className={btn.link} onClick={onEdit}>
              แก้ไขข้อมูล Station
            </button>
          </div>
          <dl className={s.infoGrid}>
            <div>
              <dt className={s.infoLabel}>ชื่อ Station</dt>
              <dd className={s.infoValue}>{station.name}</dd>
            </div>
            <div>
              <dt className={s.infoLabel}>ขั้นตอนการผลิต</dt>
              <dd className={s.infoValue}>{station.process}</dd>
            </div>
            <div>
              <dt className={s.infoLabel}>Cycle time</dt>
              <dd className={s.infoValue}>{oneDecimal(station.cycleTime)} วินาที</dd>
            </div>
            <div>
              <dt className={s.infoLabel}>Tolerance</dt>
              <dd className={s.infoValue}>± {oneDecimal(station.tolerance)} วินาที</dd>
            </div>
            <div className={s.infoWide}>
              <dt className={s.infoLabel}>กล้องที่เชื่อมต่อ</dt>
              <dd className={s.infoValue}>{cameraLabel(cameras, station.cameraId)}</dd>
            </div>
            <div className={s.infoWide}>
              <dt className={s.infoLabel}>สถานะการทำงาน</dt>
              <dd className={s.statusRow}>
                <span className={station.isActive ? s.activeBadge : s.pendingBadge}>
                  {station.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                </span>
                {station.isActive ? (
                  <button type="button" className={btn.link} onClick={() => void toggle(false)}>
                    ปิดการทำงาน
                  </button>
                ) : (
                  <button type="button" className={btn.link} disabled={!model} onClick={() => void toggle(true)}>
                    เปิดการทำงาน
                  </button>
                )}
                {!station.isActive && !model && (
                  <span className={s.statusHint}>ต้องฝึกโมเดลก่อนจึงจะเปิดใช้งานได้</span>
                )}
              </dd>
              {statusError && (
                <p role="alert" className={s.statusError}>
                  {statusError}
                </p>
              )}
            </div>
          </dl>
        </section>

        <section className={s.card} aria-label="โมเดลปัญญาประดิษฐ์ที่ใช้งาน">
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>โมเดลปัญญาประดิษฐ์ที่ใช้งาน</h2>
            {model ? (
              <span className={s.activeBadge}>ใช้งานอยู่</span>
            ) : (
              <span className={s.pendingBadge}>รอฝึกโมเดล</span>
            )}
          </div>

          {model ? (
            <>
              <p className={s.modelName}>{model.name}</p>
              <p className={s.modelMeta}>
                {model.classCount} คลาส · Accuracy {percent(model.accuracy)} · อัปเดต{' '}
                {formatDateTime(model.trainedAt)}
              </p>
              <div className={s.modelActions}>
                <button type="button" className={btn.secondary} onClick={onOpenHistory}>
                  ดูโมเดล
                </button>
                <button type="button" className={btn.primary} onClick={() => setChanging(true)}>
                  เปลี่ยนโมเดล
                </button>
              </div>
            </>
          ) : (
            <>
              <p className={s.modelMeta}>
                {station.models.length > 0
                  ? 'Station นี้มีโมเดลที่ฝึกแล้วแต่ยังไม่ได้เปิดใช้งาน เลือกรุ่นที่ต้องการใช้งานได้'
                  : 'Station นี้ยังไม่มีโมเดลสำหรับตรวจชิ้นงาน ฝึกโมเดลรุ่นแรกเพื่อเริ่มใช้งาน'}
              </p>
              <div className={s.modelActions}>
                {station.models.length > 0 && (
                  <button type="button" className={btn.secondary} onClick={onOpenHistory}>
                    ดูโมเดล
                  </button>
                )}
                <button type="button" className={btn.primary} onClick={onTrainNew}>
                  {station.models.length > 0 ? 'เทรนโมเดลใหม่' : 'ฝึกโมเดลรุ่นแรก'}
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      <section className={s.card} aria-label="กิจกรรมล่าสุดในสถานี">
        <div className={s.cardHead}>
          <h2 className={s.cardTitle}>กิจกรรมล่าสุดในสถานี</h2>
          <button type="button" className={btn.link} onClick={() => void openAllActivity()}>
            ดูประวัติทั้งหมด →
          </button>
        </div>
        {latest.length === 0 ? (
          <p className={s.activityEmpty}>ยังไม่มีกิจกรรม</p>
        ) : (
          <ul className={s.activityList}>
            {latest.map((log) => (
              <ActivityRow key={log.id} log={log} />
            ))}
          </ul>
        )}
      </section>

      {changing && (
        <ChangeModelModal
          station={station}
          onClose={() => setChanging(false)}
          onConfirm={async (modelId) => {
            await onActivateModel(modelId)
            setChanging(false)
          }}
          onTrainNew={() => {
            setChanging(false)
            onTrainNew()
          }}
        />
      )}

      {allActivity && (
        <Modal
          title={`ประวัติกิจกรรมทั้งหมด — ${station.name}`}
          size="lg"
          onClose={closeAllActivity}
        >
          {allActivity.logs === null ? (
            <p className={s.activityEmpty}>กำลังโหลด…</p>
          ) : (
            <>
              {allActivity.error && (
                <p role="alert" className={s.statusError}>
                  {allActivity.error}
                </p>
              )}
              <ul className={s.activityList}>
                {allActivity.logs.map((log) => (
                  <ActivityRow key={log.id} log={log} />
                ))}
              </ul>
            </>
          )}
        </Modal>
      )}
    </div>
  )
}
