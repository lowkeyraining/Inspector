// โมดัลลบ Station (UC3) — ปกติถามยืนยันก่อนลบ
// ถ้า Station กำลังเปิดใช้งานระบบตรวจจับภาพสดอยู่ จะแสดงข้อความเตือนและไม่อนุญาตให้ลบ

import { useState } from 'react'
import { errorMessage } from '../../lib/stationApi'
import { deleteBlockedReason, type StationRecord } from '../../lib/stationData'
import { btn, deleteModal as s } from '../../lib/stationStyles'
import { Modal } from './ui'

type Props = {
  station: StationRecord
  /** ลบจริงที่ backend — โยนข้อผิดพลาดถ้าลบไม่ได้ (เช่น 409) */
  onConfirm: () => Promise<void>
  onClose: () => void
  /** ถ้ามี จะโชว์ปุ่มไปหน้ารายละเอียดเพื่อปิดการทำงาน (ใช้ตอนเรียกจากหน้ารายการ) */
  onOpenDetail?: () => void
}

export default function DeleteStationModal({ station, onConfirm, onClose, onOpenDetail }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const blocked = deleteBlockedReason(station)

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  if (blocked) {
    return (
      <Modal title="ไม่สามารถลบ Station ได้" size="sm" onClose={onClose}>
        <p role="alert" className={s.warning}>
          {blocked}
        </p>
        <div className={s.actions}>
          <button type="button" className={btn.ghost} onClick={onClose}>
            ปิด
          </button>
          {onOpenDetail && (
            <button type="button" className={btn.primary} onClick={onOpenDetail}>
              ไปปิดการทำงานที่หน้ารายละเอียด
            </button>
          )}
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="ยืนยันการลบ Station" size="sm" onClose={onClose}>
      <p className={s.text}>
        ต้องการลบ <strong>{station.name}</strong> ({station.process}) ออกจากไลน์การผลิตหรือไม่?
      </p>
      <p className={s.note}>โมเดล ชุดข้อมูลรูปภาพ และประวัติกิจกรรมของสถานีนี้จะถูกลบไปด้วย และย้อนกลับไม่ได้</p>
      {error && (
        <p role="alert" className={s.warning}>
          {error}
        </p>
      )}
      <div className={s.actions}>
        <button type="button" className={btn.ghost} onClick={onClose}>
          ยกเลิก
        </button>
        <button type="button" className={btn.danger} disabled={busy} onClick={() => void confirm()}>
          ลบ Station
        </button>
      </div>
    </Modal>
  )
}
