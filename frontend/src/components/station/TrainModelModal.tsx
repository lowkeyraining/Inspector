// โมดัลเทรนโมเดลรุ่นใหม่ให้ Station ที่มีอยู่แล้ว — ใช้ TrainingPanel ตัวเดียวกับ Wizard
// ชุดข้อมูล (คลาส/รูป) ของ Station เก็บอยู่ที่ backend จึงอยู่ครบทุกครั้งที่เปิด

import type { StationRecord } from '../../lib/stationData'
import TrainingPanel from './TrainingPanel'
import { Modal } from './ui'

type Props = {
  station: StationRecord
  onChanged: () => Promise<void>
  onClose: () => void
}

export default function TrainModelModal({ station, onChanged, onClose }: Props) {
  return (
    <Modal title={`เทรนโมเดลใหม่ — ${station.name}`} size="xxl" onClose={onClose}>
      <TrainingPanel
        station={station}
        onChanged={onChanged}
        onConfirm={onClose}
        onBack={onClose}
        backLabel="ปิด"
      />
    </Modal>
  )
}
