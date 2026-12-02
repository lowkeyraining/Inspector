// ชิ้นส่วน UI ที่ใช้ซ้ำในหน้า Station — โมดัล และช่องกรอกพร้อมป้ายกำกับ/ข้อความผิดพลาด

import { useEffect, useId, type ReactNode } from 'react'
import { form as f, modal as m } from '../../lib/stationStyles'

type ModalProps = {
  title: string
  onClose: () => void
  size?: keyof typeof m.size
  children: ReactNode
}

/** โมดัลกลางจอ — ปิดได้ด้วยปุ่ม ✕ หรือ Esc (ไม่ปิดเมื่อคลิกพื้นหลัง กันข้อมูลที่กรอกหายโดยไม่ตั้งใจ) */
export function Modal({ title, onClose, size = 'md', children }: ModalProps) {
  const titleId = useId()

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className={m.overlay}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${m.panel} ${m.size[size]}`}
      >
        <div className={m.header}>
          <h2 id={titleId} className={m.title}>
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="ปิด" className={m.close}>
            ✕
          </button>
        </div>
        <div className={m.body}>{children}</div>
      </div>
    </div>
  )
}

type FieldProps = {
  label: string
  required?: boolean
  error?: string
  hint?: string
  children: ReactNode
}

/** ช่องกรอก: label ครอบ input ไว้ (กดป้ายแล้วโฟกัสช่อง) ข้อความผิดพลาดอยู่ใต้ช่อง */
export function Field({ label, required, error, hint, children }: FieldProps) {
  return (
    <div className={f.field}>
      <label className={f.label}>
        <span>
          {label}
          {required && (
            <span className={f.required} aria-hidden="true">
              {' '}
              *
            </span>
          )}
        </span>
        {children}
      </label>
      {error ? (
        <p role="alert" className={f.error}>
          {error}
        </p>
      ) : (
        hint && <p className={f.hint}>{hint}</p>
      )}
    </div>
  )
}
