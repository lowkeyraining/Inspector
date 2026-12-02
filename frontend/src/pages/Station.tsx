// หน้า Station — รายการสถานีตรวจสอบ, ป็อบอัพเพิ่ม/แก้ไข Station (Wizard), รายละเอียด และประวัติโมเดล
// ข้อมูลทั้งหมดมาจาก backend (ส่วน Station: app/station) — ไม่มี mock data

import { useState } from 'react'
import PageShell from '../components/PageShell'
import ModelHistory from '../components/station/ModelHistory'
import StationDetail from '../components/station/StationDetail'
import StationList from '../components/station/StationList'
import StationWizard from '../components/station/StationWizard'
import TrainModelModal from '../components/station/TrainModelModal'
import { useStations } from '../lib/useStations'

type View = { kind: 'list' } | { kind: 'detail'; id: string } | { kind: 'history'; id: string }

export default function Station() {
  const {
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
  } = useStations()
  const [view, setView] = useState<View>({ kind: 'list' })
  const [wizard, setWizard] = useState<{ mode: 'create' } | { mode: 'edit'; id: string } | null>(null)
  /** id ของ Station ที่กำลังเปิดโมดัลเทรนโมเดลใหม่ */
  const [trainingId, setTrainingId] = useState<string | null>(null)

  // Station ที่กำลังดูอยู่ถูกลบไปแล้ว (หรือ id ไม่มีจริง) ให้ตกกลับไปหน้ารายการ
  const current = view.kind === 'list' ? undefined : stations.find((s) => s.id === view.id)
  const training = trainingId ? stations.find((s) => s.id === trainingId) : undefined
  const editing = wizard?.mode === 'edit' ? stations.find((s) => s.id === wizard.id) : undefined

  function renderContent() {
    if (status === 'loading') {
      return <p className="py-10 text-center text-sm text-ink-muted">กำลังโหลดข้อมูล Station…</p>
    }
    if (status === 'error') {
      return (
        <div role="alert" className="space-y-3 rounded-xl border border-line bg-surface p-6 text-center">
          <p className="text-sm text-alert">{error}</p>
          <button
            type="button"
            onClick={() => void reload()}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-surface hover:bg-brand/90"
          >
            ลองอีกครั้ง
          </button>
        </div>
      )
    }

    if (current && view.kind === 'detail') {
      return (
        <StationDetail
          key={current.id}
          station={current}
          cameras={cameras}
          onBack={() => setView({ kind: 'list' })}
          onEdit={() => setWizard({ mode: 'edit', id: current.id })}
          onActivateModel={async (modelId) => {
            await activateModel(current.id, modelId)
          }}
          onToggleActive={async (isActive) => {
            await setStationActive(current.id, isActive)
          }}
          onTrainNew={() => setTrainingId(current.id)}
          onOpenHistory={() => setView({ kind: 'history', id: current.id })}
        />
      )
    }

    if (current && view.kind === 'history') {
      return (
        <ModelHistory
          station={current}
          onBack={() => setView({ kind: 'detail', id: current.id })}
          onActivate={async (modelId) => {
            await activateModel(current.id, modelId)
          }}
          onTrainNew={() => setTrainingId(current.id)}
        />
      )
    }

    return (
      <StationList
        stations={stations}
        onAdd={() => setWizard({ mode: 'create' })}
        onOpen={(id) => setView({ kind: 'detail', id })}
        onEdit={(id) => setWizard({ mode: 'edit', id })}
        onDelete={removeStation}
      />
    )
  }

  return (
    <>
      <PageShell
        title="Station"
        description="จัดการสถานีตรวจสอบและการตั้งค่าของแต่ละจุดในสายการผลิต"
      >
        {renderContent()}
      </PageShell>

      {wizard && (wizard.mode === 'create' || editing) && (
        <StationWizard
          key={wizard.mode === 'edit' ? wizard.id : 'create'}
          mode={wizard.mode}
          station={editing}
          stations={stations}
          cameras={cameras}
          onClose={() => setWizard(null)}
          onCreate={createStation}
          onUpdate={updateStation}
          onDelete={removeStation}
          onChanged={reload}
          onOpenStation={(id) => {
            setWizard(null)
            setView({ kind: 'detail', id })
          }}
        />
      )}

      {training && (
        <TrainModelModal station={training} onChanged={reload} onClose={() => setTrainingId(null)} />
      )}
    </>
  )
}
