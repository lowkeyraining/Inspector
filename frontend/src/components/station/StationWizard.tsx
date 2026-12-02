// Wizard ป็อบอัพของ Station 3 ขั้น: ตั้งค่า Station → ฝึกโมเดล → เสร็จสิ้น (ภาพ 19, Activity Diagram ภาพ 11)
// ใช้ทั้ง "เพิ่ม Station ใหม่" และ "แก้ไข Station" (หน้าตาและขั้นตอนเดียวกัน)
//  - เพิ่ม: กด "ถัดไป: ฝึกโมเดล" แล้ว backend บันทึก Station สถานะ "รอฝึกโมเดล" ทันที แล้วเข้าขั้นฝึกโมเดล
//  - แก้ไข: ฟอร์มมีค่าเดิมของ Station กด "บันทึก" อัปเดตทันที (UC2) หรือ "ถัดไป: ฝึกโมเดล" เพื่อฝึกรุ่นใหม่ต่อ

import { useState } from 'react'
import { oneDecimal, percent, stationOrder } from '../../lib/format'
import { errorMessage } from '../../lib/stationApi'
import {
  activeModel,
  cameraLabel,
  parseNumber,
  validateCycle,
  validateRequired,
  validateTolerance,
  type CameraOption,
  type StationDraft,
  type StationEdit,
  type StationRecord,
} from '../../lib/stationData'
import { btn, form as f, wizard as s } from '../../lib/stationStyles'
import DeleteStationModal from './DeleteStationModal'
import TrainingPanel from './TrainingPanel'
import { Field, Modal } from './ui'

type Props = {
  mode: 'create' | 'edit'
  /** Station ที่กำลังแก้ไข (ใช้เมื่อ mode = 'edit') */
  station?: StationRecord
  /** Station ล่าสุดจาก backend — ใช้ดึงข้อมูลที่เปลี่ยนไปมาแสดงในขั้นฝึกโมเดล/หน้าสรุป */
  stations: StationRecord[]
  cameras: CameraOption[]
  onClose: () => void
  onCreate: (draft: StationDraft) => Promise<StationRecord>
  onUpdate: (id: string, edit: StationEdit) => Promise<StationRecord>
  onDelete: (id: string) => Promise<void>
  /** โหลดรายการ Station ใหม่จาก backend */
  onChanged: () => Promise<void>
  onOpenStation: (id: string) => void
}

type Step = 1 | 2 | 3

type Values = { name: string; process: string; cameraId: string; cycle: string; tolerance: string }
type Errors = Partial<Record<keyof Values, string>>

const STEPS = ['ตั้งค่า Station', 'ฝึกโมเดล', 'เสร็จสิ้น'] as const

function Stepper({ step }: { step: Step }) {
  return (
    <ol className={s.stepper} aria-label="ขั้นตอน">
      {STEPS.map((label, i) => {
        const n = (i + 1) as Step
        const state = n < step ? 'done' : n === step ? 'current' : 'todo'
        return (
          <li key={label} className={s.stepItem} aria-current={state === 'current' ? 'step' : undefined}>
            <span className={s.stepDot[state]}>{state === 'done' ? '✓' : n}</span>
            <span className={s.stepLabel[state]}>{label}</span>
            {i < STEPS.length - 1 && <span className={state === 'done' ? s.lineDone : s.line} aria-hidden="true" />}
          </li>
        )
      })}
    </ol>
  )
}

function validate(values: Values, editing: boolean): Errors {
  return {
    name: editing ? validateRequired(values.name, 'ชื่อ Station') : undefined,
    process: validateRequired(values.process, 'ชื่อขั้นตอน'),
    cameraId: values.cameraId ? undefined : 'กรุณาเลือกกล้อง',
    cycle: validateCycle(values.cycle),
    tolerance: validateTolerance(values.tolerance),
  }
}

export default function StationWizard({
  mode,
  station,
  stations,
  cameras,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onChanged,
  onOpenStation,
}: Props) {
  const editing = mode === 'edit' && station !== undefined
  const [step, setStep] = useState<Step>(1)
  const [values, setValues] = useState<Values>({
    name: station?.name ?? '',
    process: station?.process ?? '',
    cameraId: station?.cameraId ?? '',
    cycle: station ? String(station.cycleTime) : '',
    tolerance: station ? String(station.tolerance) : '',
  })
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [stationId, setStationId] = useState<string | null>(station?.id ?? null)
  const [deleting, setDeleting] = useState(false)

  const errors: Errors = submitted ? validate(values, editing) : {}
  const live = stationId ? (stations.find((st) => st.id === stationId) ?? station) : undefined
  const model = live ? activeModel(live) : undefined
  /** ลำดับที่แสดง: ของ Station ที่แก้ไข หรือ (ตอนเพิ่ม) ลำดับถัดไปที่ backend จะกำหนดให้ */
  const nextOrder = stations.reduce((max, st) => Math.max(max, st.order), 0) + 1
  const shownOrder = station ? station.order : nextOrder

  function setValue(key: keyof Values, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }))
    setSaveError(null)
  }

  /** ตรวจสอบ (Cycle Time ต้องมากกว่า 0) → บันทึกลง backend → ไปขั้นถัดไป */
  async function submitSetup(next: 'train' | 'done') {
    setSubmitted(true)
    if (Object.values(validate(values, editing)).some(Boolean)) return

    setSaving(true)
    setSaveError(null)
    try {
      let saved: StationRecord
      if (editing && station) {
        saved = await onUpdate(station.id, {
          name: values.name.trim(),
          process: values.process.trim(),
          cameraId: values.cameraId,
          cycleTime: parseNumber(values.cycle),
          tolerance: parseNumber(values.tolerance),
        })
      } else {
        saved = await onCreate({
          process: values.process.trim(),
          cameraId: values.cameraId,
          cycleTime: parseNumber(values.cycle),
          tolerance: parseNumber(values.tolerance),
        })
      }
      setStationId(saved.id)
      setStep(next === 'train' ? 2 : 3)
    } catch (e) {
      setSaveError(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const title = editing ? 'แก้ไข Station' : 'เพิ่ม Station ใหม่'

  return (
    <Modal title={title} size={step === 2 ? 'xxl' : 'md'} onClose={onClose}>
      <Stepper step={step} />

      {step === 1 && (
        <div className={s.form}>
          <div className={s.pair}>
            <Field label="ลำดับที่ในไลน์" required hint="ระบบกำหนดให้อัตโนมัติ">
              <input type="text" readOnly value={stationOrder(shownOrder)} className={f.inputReadOnly} />
            </Field>
            <Field label="ชื่อขั้นตอน" required error={errors.process}>
              <input
                type="text"
                value={values.process}
                placeholder="เช่น บรรจุ"
                className={errors.process ? f.inputError : f.input}
                onChange={(e) => setValue('process', e.target.value)}
              />
            </Field>
          </div>

          {editing && (
            <Field label="ชื่อ Station" required error={errors.name}>
              <input
                type="text"
                value={values.name}
                className={errors.name ? f.inputError : f.input}
                onChange={(e) => setValue('name', e.target.value)}
              />
            </Field>
          )}

          <Field label="เลือกกล้อง" required error={errors.cameraId}>
            <select
              value={values.cameraId}
              className={errors.cameraId ? f.selectError : f.select}
              onChange={(e) => setValue('cameraId', e.target.value)}
            >
              <option value="">เลือกกล้องที่ต้องการ</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>

          <fieldset className={s.fieldset}>
            <legend className={s.legend}>เวลามาตรฐานต่อชิ้น (Cycle time)</legend>
            <div className={s.pair}>
              <Field label="เวลามาตรฐาน (วินาที)" required error={errors.cycle}>
                <input
                  type="text"
                  inputMode="decimal"
                  value={values.cycle}
                  placeholder="ระบุเวลาเป็นวินาที"
                  className={errors.cycle ? f.inputError : f.input}
                  onChange={(e) => setValue('cycle', e.target.value)}
                />
              </Field>
              <Field label="ช่วงที่ยอมรับได้ (± วินาที)" required error={errors.tolerance}>
                <input
                  type="text"
                  inputMode="decimal"
                  value={values.tolerance}
                  placeholder="ระบุค่าความเบี่ยงเบน"
                  className={errors.tolerance ? f.inputError : f.input}
                  onChange={(e) => setValue('tolerance', e.target.value)}
                />
              </Field>
            </div>
          </fieldset>

          {saveError && (
            <p role="alert" className={s.saveError}>
              {saveError}
            </p>
          )}

          <div className={s.actionsBetween}>
            {editing ? (
              <button type="button" className={btn.linkDanger} onClick={() => setDeleting(true)}>
                ลบ Station
              </button>
            ) : (
              <button type="button" className={btn.secondary} onClick={onClose}>
                ยกเลิก
              </button>
            )}
            <div className={s.actionsGroup}>
              {editing && (
                <>
                  <button type="button" className={btn.ghost} onClick={onClose}>
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    className={btn.secondary}
                    disabled={saving}
                    onClick={() => void submitSetup('done')}
                  >
                    บันทึก
                  </button>
                </>
              )}
              <button
                type="button"
                className={btn.primary}
                disabled={saving}
                onClick={() => void submitSetup('train')}
              >
                ถัดไป: ฝึกโมเดล →
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 2 && live && (
        <>
          <p role="status" className={s.savedNotice}>
            {editing
              ? `บันทึกการแก้ไข ${live.name} เรียบร้อยแล้ว — ฝึกโมเดลรุ่นใหม่ต่อได้ทันที`
              : `บันทึก ${live.name} (${live.process}) เรียบร้อยแล้ว — สถานะ: รอฝึกโมเดล ฝึกโมเดลต่อได้ทันที`}
          </p>
          <TrainingPanel
            station={live}
            onChanged={onChanged}
            onConfirm={() => setStep(3)}
            onBack={onClose}
            backLabel="ฝึกภายหลัง"
          />
        </>
      )}

      {step === 3 && live && (
        <div className={s.done}>
          <div className={s.doneIcon} aria-hidden="true">
            ✓
          </div>
          <h3 className={s.doneTitle}>{editing ? 'บันทึกการแก้ไขเรียบร้อยแล้ว' : 'สร้าง Station เรียบร้อยแล้ว'}</h3>
          <p className={s.doneText}>
            {editing ? `อัปเดตข้อมูลของ ${live.name} แล้ว` : `เพิ่ม ${live.name} เข้าไปในตารางสถานีแล้ว`}
          </p>

          <dl className={s.summary}>
            <div className={s.summaryRow}>
              <dt>ชื่อ Station</dt>
              <dd>{live.name}</dd>
            </div>
            <div className={s.summaryRow}>
              <dt>ขั้นตอน</dt>
              <dd>{live.process}</dd>
            </div>
            <div className={s.summaryRow}>
              <dt>กล้อง</dt>
              <dd>{cameraLabel(cameras, live.cameraId)}</dd>
            </div>
            <div className={s.summaryRow}>
              <dt>เวลามาตรฐาน</dt>
              <dd>
                {oneDecimal(live.cycleTime)} ± {oneDecimal(live.tolerance)} วิ
              </dd>
            </div>
            <div className={s.summaryRow}>
              <dt>โมเดล</dt>
              <dd>
                {model
                  ? `${model.name} · ${model.classCount} คลาส · Accuracy ${percent(model.accuracy)}`
                  : 'รอฝึกโมเดล'}
              </dd>
            </div>
          </dl>

          <div className={s.doneActions}>
            <button type="button" className={btn.secondary} onClick={() => onOpenStation(live.id)}>
              ดูรายละเอียด Station
            </button>
            <button type="button" className={btn.primary} onClick={onClose}>
              เสร็จสิ้น
            </button>
          </div>
        </div>
      )}

      {deleting && station && (
        <DeleteStationModal
          station={live ?? station}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await onDelete(station.id)
            setDeleting(false)
            onClose()
          }}
        />
      )}
    </Modal>
  )
}
