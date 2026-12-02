// มุมมองรายการ Station — ตาราง ลำดับ/ขั้นตอน/โมเดล/เวลามาตรฐาน และปุ่มจัดการ

import { useState } from 'react'
import { oneDecimal, percent, stationOrder } from '../../lib/format'
import { activeModel, type StationRecord } from '../../lib/stationData'
import { btn, stationList as s } from '../../lib/stationStyles'
import EmptyState from '../EmptyState'
import DeleteStationModal from './DeleteStationModal'

type Props = {
  stations: StationRecord[]
  onAdd: () => void
  /** เปิดมุมมองรายละเอียด */
  onOpen: (id: string) => void
  /** เปิดป็อบอัพแก้ไข Station */
  onEdit: (id: string) => void
  /** ลบ Station ที่ backend — โยนข้อผิดพลาดถ้าลบไม่ได้ (เช่น กำลังเปิดใช้งานอยู่) */
  onDelete: (id: string) => Promise<void>
}

function ModelBadge({ station }: { station: StationRecord }) {
  const model = activeModel(station)
  if (!model) return <span className={s.pendingBadge}>รอฝึกโมเดล</span>

  return (
    <span className={s.badge}>
      <span className={s.badgeName}>{model.name}</span>
      <span className={s.badgeDivider} aria-hidden="true">
        |
      </span>
      <span>
        {model.classCount} คลาส · Accuracy {percent(model.accuracy)}
      </span>
    </span>
  )
}

export default function StationList({ stations, onAdd, onOpen, onEdit, onDelete }: Props) {
  const [pendingDelete, setPendingDelete] = useState<StationRecord | null>(null)

  async function confirmDelete() {
    if (!pendingDelete) return
    await onDelete(pendingDelete.id)
    setPendingDelete(null)
  }

  function openDetailToDeactivate() {
    if (pendingDelete) onOpen(pendingDelete.id)
    setPendingDelete(null)
  }

  return (
    <div className={s.wrap}>
      <div className={s.toolbar}>
        <button type="button" onClick={onAdd} className={btn.primary}>
          + เพิ่ม Station ใหม่
        </button>
      </div>

      {stations.length === 0 ? (
        <EmptyState
          title="ยังไม่มี Station"
          description="เพิ่ม Station แรกของสายการผลิต แล้วฝึกโมเดลให้ตรวจชิ้นงานที่จุดนั้น"
          action={{ label: '+ เพิ่ม Station ใหม่', onClick: onAdd }}
        />
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr className={s.headRow}>
                <th scope="col" className={s.th}>
                  ลำดับ
                </th>
                <th scope="col" className={s.th}>
                  ขั้นตอน
                </th>
                <th scope="col" className={s.th}>
                  โมเดลปัญญาประดิษฐ์
                </th>
                <th scope="col" className={s.th}>
                  เวลามาตรฐาน
                </th>
                <th scope="col" className={s.thRight}>
                  การจัดการ
                </th>
              </tr>
            </thead>
            <tbody className={s.body}>
              {stations.map((station) => (
                <tr key={station.id} className={s.row} onClick={() => onOpen(station.id)}>
                  <td className={s.tdOrder}>{stationOrder(station.order)}</td>
                  <td className={s.td}>{station.process}</td>
                  <td className={s.td}>
                    <ModelBadge station={station} />
                  </td>
                  <td className={s.td}>
                    {oneDecimal(station.cycleTime)} ± {oneDecimal(station.tolerance)} วิ
                  </td>
                  <td className={s.tdActions}>
                    <div className={s.actions} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className={btn.link}
                        aria-label={`ดูรายละเอียด ${station.name}`}
                        onClick={() => onOpen(station.id)}
                      >
                        ดูรายละเอียด
                      </button>
                      <button
                        type="button"
                        className={btn.link}
                        aria-label={`แก้ไข ${station.name}`}
                        onClick={() => onEdit(station.id)}
                      >
                        แก้ไข
                      </button>
                      <button
                        type="button"
                        className={btn.linkDanger}
                        aria-label={`ลบ ${station.name}`}
                        onClick={() => setPendingDelete(station)}
                      >
                        ลบ
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pendingDelete && (
        <DeleteStationModal
          station={pendingDelete}
          onConfirm={confirmDelete}
          onClose={() => setPendingDelete(null)}
          onOpenDetail={openDetailToDeactivate}
        />
      )}
    </div>
  )
}
