// ส่วนฝึกโมเดล — 3 คอลัมน์ตามภาพ 20 ในเอกสาร: คลาส (Classes) | การฝึกโมเดล (Training) | ทดสอบโมเดล (Preview)
// ทำงานกับ backend จริง: คลาส/รูปถูกเก็บที่เซิร์ฟเวอร์, เทรนเป็นงานเบื้องหลัง (poll ความคืบหน้า),
// ทดสอบ Preview ด้วยโมเดลที่ฝึกแล้ว และยืนยันเปิดใช้งานรุ่นนั้น
// ใช้ร่วมกันทั้งใน Wizard เพิ่ม/แก้ไข Station และโมดัล "เทรนโมเดลใหม่"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { percent } from '../../lib/format'
import * as api from '../../lib/stationApi'
import {
  ALGORITHMS,
  ALGORITHM_LABELS,
  MAX_BATCH_SIZE,
  MAX_EPOCHS,
  TRAINING_DEFAULTS,
  activeModel,
  buildSuggestions,
  formatDateTime,
  isImageFile,
  normalizeTrainingConfig,
  rejectedFilesMessage,
  validateClassName,
  type Algorithm,
  type AlgorithmInfo,
  type DatasetClass,
  type Prediction,
  type StationRecord,
  type TrainingConfig,
  type TrainingJob,
} from '../../lib/stationData'
import { btn, form as f, trainingPanel as s } from '../../lib/stationStyles'
import { chartColors } from '../../lib/theme'
import { Field } from './ui'

type Props = {
  /** Station ล่าสุดจาก backend (มีรายการโมเดลที่เคยฝึก) */
  station: StationRecord
  /** เรียกหลังมีการเปลี่ยนแปลงฝั่ง backend ที่กระทบข้อมูล Station (ฝึกเสร็จ/สลับโมเดล) ให้โหลดข้อมูลใหม่ */
  onChanged: () => Promise<void> | void
  /** ผู้ใช้กดยืนยันเปิดใช้งานรุ่นที่ฝึกเสร็จแล้ว */
  onConfirm: () => void
  onBack?: () => void
  backLabel?: string
}

const MAX_THUMBS = 8
const POLL_MS = 1000
const UPLOAD_PARALLEL = 4

const FALLBACK_ALGORITHMS: AlgorithmInfo[] = ALGORITHMS.map((name) => ({
  name,
  label: ALGORITHM_LABELS[name],
  supported: true,
  reason: null,
}))

function TrainingChart({
  data,
  totalEpochs,
}: {
  data: { epoch: number; accuracy: number; loss: number }[]
  totalEpochs: number
}) {
  return (
    <div className={s.chartBox}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={chartColors.grid} vertical={false} />
          <XAxis
            dataKey="epoch"
            type="number"
            domain={[1, Math.max(2, totalEpochs)]}
            allowDecimals={false}
            stroke={chartColors.axis}
            fontSize={12}
            tickLine={false}
          />
          <YAxis
            yAxisId="acc"
            domain={[0, 1]}
            stroke={chartColors.axis}
            fontSize={12}
            width={40}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
          />
          <YAxis
            yAxisId="loss"
            orientation="right"
            domain={[0, 'auto']}
            stroke={chartColors.axis}
            fontSize={12}
            width={36}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => v.toFixed(1)}
          />
          <Tooltip
            contentStyle={{
              background: chartColors.surface,
              border: `1px solid ${chartColors.grid}`,
              borderRadius: 8,
              fontSize: 12,
            }}
            labelFormatter={(label) => `Epoch ${String(label)}`}
            formatter={(value, name) =>
              typeof value === 'number'
                ? name === 'Accuracy'
                  ? percent(value)
                  : value.toFixed(3)
                : String(value)
            }
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line
            yAxisId="acc"
            type="monotone"
            dataKey="accuracy"
            name="Accuracy"
            stroke={chartColors.series}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            yAxisId="loss"
            type="monotone"
            dataKey="loss"
            name="Loss"
            stroke={chartColors.axis}
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function TrainingPanel({ station, onChanged, onConfirm, onBack, backLabel = 'ย้อนกลับ' }: Props) {
  const sid = station.id

  const [classes, setClasses] = useState<DatasetClass[] | null>(null)
  const [algorithms, setAlgorithms] = useState<AlgorithmInfo[]>(FALLBACK_ALGORITHMS)
  const [panelError, setPanelError] = useState<string | null>(null)

  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [nameError, setNameError] = useState<string | undefined>()
  const [renaming, setRenaming] = useState<{ id: string; value: string; error?: string } | null>(null)
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({})
  const [uploading, setUploading] = useState<{ classId: string; done: number; total: number } | null>(null)
  const [drive, setDrive] = useState<{ classId: string; url: string; busy: boolean; message?: string } | null>(null)

  const [config, setConfig] = useState<TrainingConfig>({ ...TRAINING_DEFAULTS })
  const [configNotice, setConfigNotice] = useState<string | null>(null)
  const [startError, setStartError] = useState<string | null>(null)

  const [job, setJob] = useState<TrainingJob | null>(null)
  /** true = แสดงความคืบหน้า/ผลของงานล่าสุด; false = แสดงหน้าตั้งค่า (เช่น หลังกด "ฝึกใหม่") */
  const [showJob, setShowJob] = useState(false)
  const [starting, setStarting] = useState(false)

  const [testFile, setTestFile] = useState<File | null>(null)
  const [testUrl, setTestUrl] = useState<string | null>(null)
  const [testError, setTestError] = useState<string | null>(null)
  const [prediction, setPrediction] = useState<Prediction | null>(null)
  const [predictError, setPredictError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [showPrevious, setShowPrevious] = useState(false)

  const onChangedRef = useRef(onChanged)
  const testUrlRef = useRef<string | null>(null)
  useEffect(() => {
    onChangedRef.current = onChanged
    testUrlRef.current = testUrl
  })
  useEffect(
    () => () => {
      if (testUrlRef.current) URL.revokeObjectURL(testUrlRef.current)
    },
    [],
  )

  // ---- โหลดข้อมูลตั้งต้น ----
  const reloadClasses = useCallback(async () => {
    try {
      setClasses(await api.listClasses(sid))
    } catch (e) {
      setPanelError(api.errorMessage(e))
    }
  }, [sid])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [cls, algos, latest] = await Promise.all([
          api.listClasses(sid),
          api.listAlgorithms().catch(() => FALLBACK_ALGORITHMS),
          api.getTraining(sid),
        ])
        if (cancelled) return
        setClasses(cls)
        setAlgorithms(algos)
        setJob(latest)
        // กลับเข้ามาระหว่างฝึก หรือฝึกเสร็จแล้วแต่ยังไม่เคยกดยืนยัน → แสดงต่อจากเดิม
        if (latest) {
          const pending = station.models.find((m) => m.id === latest.versionId)
          if (latest.status === 'running' || (latest.status === 'completed' && pending && !pending.confirmed)) {
            setShowJob(true)
          }
        }
      } catch (e) {
        if (!cancelled) setPanelError(api.errorMessage(e))
      }
    })()
    return () => {
      cancelled = true
    }
    // โหลดครั้งเดียวตอนเปิด (station.models ใช้ตัดสินใจครั้งแรกเท่านั้น)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid])

  // ---- ติดตามความคืบหน้าการฝึก (real-time) ----
  const running = showJob && job?.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(async () => {
      try {
        const next = await api.getTraining(sid)
        if (!next) return
        setJob(next)
        if (next.status !== 'running') await onChangedRef.current()
      } catch {
        // เครือข่ายสะดุดชั่วคราว — รอบถัดไปค่อยลองใหม่
      }
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [running, sid])

  const locked = running
  const classList = useMemo(() => classes ?? [], [classes])
  const sampleCount = classList.reduce((n, c) => n + c.sampleCount, 0)
  const suggestions = classes ? buildSuggestions(sampleCount) : []

  const emptyClass = classList.find((c) => c.sampleCount === 0)
  const blockReason =
    classes === null
      ? 'กำลังโหลดชุดข้อมูล…'
      : classList.length < 2
        ? 'ต้องมีอย่างน้อย 2 คลาสจึงจะเริ่มฝึกได้'
        : emptyClass
          ? `คลาส ${emptyClass.name} ยังไม่มีรูปตัวอย่าง`
          : null

  const shownJob = showJob ? job : null
  const failed = shownJob?.status === 'failed'
  const finished = shownJob?.status === 'completed'
  const version = finished && shownJob?.versionId ? station.models.find((m) => m.id === shownJob.versionId) : undefined

  // ---- ทดสอบ Preview บนภาพตัวอย่างด้วยโมเดลที่เพิ่งฝึก ----
  const sampleImage = classList.flatMap((c) => c.images)[0]
  const sampleImageId = sampleImage?.id
  const versionId = version?.id
  useEffect(() => {
    if (!versionId || (!testFile && !sampleImageId)) return
    let cancelled = false
    const source = testFile ? { file: testFile } : { imageId: sampleImageId as string }
    api
      .predict(sid, versionId, source)
      .then((p) => {
        if (cancelled) return
        setPrediction(p)
        setPredictError(null)
      })
      .catch((e) => {
        if (cancelled) return
        setPrediction(null)
        setPredictError(api.errorMessage(e))
      })
    return () => {
      cancelled = true
    }
  }, [sid, versionId, testFile, sampleImageId])

  const previewUrl = testUrl ?? (sampleImage ? api.imageUrl(sid, sampleImage.id) : null)
  const topIndex = prediction ? prediction.scores.indexOf(Math.max(...prediction.scores)) : -1

  // ---- คลาส ----
  async function submitNewClass() {
    const error = validateClassName(newName, classList.map((c) => c.name))
    if (error) {
      setNameError(error)
      return
    }
    try {
      await api.addClass(sid, newName.trim())
      setNewName('')
      setNameError(undefined)
      setAdding(false)
      await reloadClasses()
    } catch (e) {
      setNameError(api.errorMessage(e))
    }
  }

  function cancelNewClass() {
    setNewName('')
    setNameError(undefined)
    setAdding(false)
  }

  function handleNameKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      void submitNewClass()
    } else if (e.key === 'Escape') {
      // กัน Esc ลามไปปิดโมดัลทั้งอัน
      e.stopPropagation()
      cancelNewClass()
    }
  }

  async function submitRename() {
    if (!renaming) return
    const others = classList.filter((c) => c.id !== renaming.id).map((c) => c.name)
    const error = validateClassName(renaming.value, others)
    if (error) {
      setRenaming({ ...renaming, error })
      return
    }
    try {
      await api.renameClass(sid, renaming.id, renaming.value.trim())
      setRenaming(null)
      await reloadClasses()
    } catch (e) {
      setRenaming({ ...renaming, error: api.errorMessage(e) })
    }
  }

  function handleRenameKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      void submitRename()
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      setRenaming(null)
    }
  }

  async function removeClass(id: string) {
    try {
      await api.deleteClass(sid, id)
      await reloadClasses()
    } catch (e) {
      setPanelError(api.errorMessage(e))
    }
  }

  // ---- รูปตัวอย่าง: หลายไฟล์ / โฟลเดอร์ / Google Drive ----
  /** อัปโหลดทีละหลายไฟล์พร้อมกัน — ปฏิเสธไฟล์ที่ไม่ใช่รูปภาพ (ทั้งฝั่งหน้าเว็บและ backend) แล้วแจ้งเตือน (UC4) */
  async function uploadFiles(classId: string, files: File[]) {
    const accepted = files.filter(isImageFile)
    let rejected = files.length - accepted.length
    let otherError: string | null = null
    setUploading({ classId, done: 0, total: accepted.length })

    let next = 0
    const worker = async () => {
      while (next < accepted.length && !otherError) {
        const file = accepted[next++]
        try {
          await api.uploadImage(sid, classId, file)
        } catch (e) {
          if (e instanceof api.ApiRequestError && e.status === 415) rejected += 1
          else otherError = api.errorMessage(e)
        }
        setUploading((u) => (u ? { ...u, done: u.done + 1 } : u))
      }
    }
    await Promise.all(Array.from({ length: Math.min(UPLOAD_PARALLEL, accepted.length) }, worker))

    setUploading(null)
    setUploadErrors((prev) => {
      const nextErrors = { ...prev }
      const message = otherError ?? (rejected > 0 ? rejectedFilesMessage(rejected) : '')
      if (message) nextErrors[classId] = message
      else delete nextErrors[classId]
      return nextErrors
    })
    await reloadClasses()
  }

  function handleFiles(classId: string, e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    // เลือกไฟล์/โฟลเดอร์เดิมซ้ำได้อีกครั้ง
    e.target.value = ''
    if (files.length > 0) void uploadFiles(classId, files)
  }

  async function importFromDrive() {
    if (!drive) return
    setDrive({ ...drive, busy: true, message: undefined })
    try {
      const res = await api.importDrive(sid, drive.classId, drive.url)
      const skipped = res.skipped.length > 0 ? ` (ข้าม ${res.skipped.length} ไฟล์: ${res.skipped[0]})` : ''
      setDrive({ ...drive, busy: false, url: '', message: `นำเข้าแล้ว ${res.imported} ภาพ${skipped}` })
      await reloadClasses()
    } catch (e) {
      setDrive({ ...drive, busy: false, message: api.errorMessage(e) })
    }
  }

  async function removeImage(imageId: string) {
    try {
      await api.deleteImage(sid, imageId)
      await reloadClasses()
    } catch (e) {
      setPanelError(api.errorMessage(e))
    }
  }

  // ---- การตั้งค่าและเริ่มฝึก ----
  function updateConfig<K extends keyof TrainingConfig>(key: K, value: TrainingConfig[K]) {
    setConfig((prev) => ({ ...prev, [key]: value }))
    setConfigNotice(null)
    setStartError(null)
  }

  async function startTraining() {
    if (blockReason) return

    // UC5 exception: ค่านอกขอบเขต → แจ้งเตือนและรีเซ็ตเป็นค่ามาตรฐาน (Default) ให้ตรวจก่อนเริ่มจริง
    const normalized = normalizeTrainingConfig(config)
    if (normalized.resetLabels.length > 0) {
      setConfig(normalized.config)
      setConfigNotice(
        `ค่า ${normalized.resetLabels.join(', ')} ไม่อยู่ในขอบเขตที่รองรับ ระบบรีเซ็ตกลับเป็นค่ามาตรฐาน (Default) แล้ว กรุณาตรวจสอบก่อนเริ่มฝึก`,
      )
      return
    }

    setConfigNotice(null)
    setStartError(null)
    setStarting(true)
    try {
      const created = await api.startTraining(sid, config)
      setJob(created)
      setShowJob(true)
      setTestFile(null)
      setPrediction(null)
      setPredictError(null)
      if (testUrl) URL.revokeObjectURL(testUrl)
      setTestUrl(null)
    } catch (e) {
      setStartError(api.errorMessage(e))
    } finally {
      setStarting(false)
    }
  }

  async function cancelTraining() {
    try {
      const next = await api.cancelTraining(sid)
      setJob(next)
      setShowJob(false)
      await onChangedRef.current()
    } catch (e) {
      setStartError(api.errorMessage(e))
    }
  }

  function resetRun() {
    setShowJob(false)
    setStartError(null)
  }

  function handleTestImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!isImageFile(file)) {
      setTestError(rejectedFilesMessage(1))
      return
    }
    setTestError(null)
    if (testUrl) URL.revokeObjectURL(testUrl)
    setTestUrl(URL.createObjectURL(file))
    setTestFile(file)
  }

  async function confirmModel() {
    if (!version) return
    setConfirming(true)
    setPredictError(null)
    try {
      await api.activateModel(sid, version.id)
      await onChangedRef.current()
      onConfirm()
    } catch (e) {
      setPredictError(api.errorMessage(e))
    } finally {
      setConfirming(false)
    }
  }

  const total = shownJob?.epochs ?? 0
  const epoch = shownJob?.epoch ?? 0
  const progress = total === 0 ? 0 : Math.round((epoch / total) * 100)
  const history = shownJob?.history ?? []
  const latest = history[history.length - 1]

  const current = activeModel(station)
  const comparisonBase = current && current.id !== version?.id ? current : null
  const accuracyDelta = version && comparisonBase ? (version.accuracy - comparisonBase.accuracy) * 100 : null
  const previousModels = [...station.models].sort((a, b) => b.version - a.version)
  const unsupported = algorithms.filter((a) => !a.supported)

  return (
    <div className={s.root}>
      {panelError && (
        <p role="alert" className={s.uploadError}>
          {panelError}
        </p>
      )}

      <div className={s.columns}>
        {/* ---------- คอลัมน์ 1: คลาส (Classes) ---------- */}
        <section className={s.column} aria-label="คลาส (Classes)">
          <div className={s.colHead}>
            <h3 className={s.colTitle}>คลาส (Classes)</h3>
            <span className={s.colBadge}>{classList.length}</span>
          </div>

          {classes === null && <p className={s.previewEmpty}>กำลังโหลดชุดข้อมูล…</p>}

          <ul className={s.classList}>
            {classList.map((c) => {
              const isRenaming = renaming?.id === c.id
              const isUploading = uploading?.classId === c.id
              return (
                <li key={c.id} className={s.classCard}>
                  <div className={s.classHead}>
                    {isRenaming ? (
                      <div className={s.renameBox}>
                        <input
                          type="text"
                          autoFocus
                          aria-label={`ชื่อคลาสใหม่ของ ${c.name}`}
                          value={renaming.value}
                          className={renaming.error ? f.inputErrorCompact : f.inputCompact}
                          onChange={(e) => setRenaming({ id: c.id, value: e.target.value, error: undefined })}
                          onKeyDown={handleRenameKeyDown}
                        />
                        {renaming.error && (
                          <p role="alert" className={f.error}>
                            {renaming.error}
                          </p>
                        )}
                        <div className={s.renameActions}>
                          <button type="button" className={btn.link} onClick={() => void submitRename()}>
                            บันทึกชื่อ
                          </button>
                          <button type="button" className={btn.linkMuted} onClick={() => setRenaming(null)}>
                            ยกเลิก
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className={s.classTitle}>
                        <span className={s.className}>{c.name}</span>
                        <span className={s.classCount}>{c.sampleCount} ตัวอย่าง</span>
                      </div>
                    )}
                    {!isRenaming && (
                      <div className={s.classTools}>
                        <button
                          type="button"
                          className={btn.link}
                          disabled={locked}
                          aria-label={`แก้ไขชื่อคลาส ${c.name}`}
                          onClick={() => setRenaming({ id: c.id, value: c.name })}
                        >
                          แก้ไขชื่อ
                        </button>
                        <button
                          type="button"
                          className={btn.linkDanger}
                          disabled={locked}
                          aria-label={`ลบคลาส ${c.name}`}
                          onClick={() => void removeClass(c.id)}
                        >
                          ลบ
                        </button>
                      </div>
                    )}
                  </div>

                  <div className={s.uploadRow}>
                    <label className={locked || uploading ? s.uploadDisabled : s.upload}>
                      เลือกไฟล์ภาพ
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={locked || uploading !== null}
                        className={s.fileInput}
                        aria-label={`เลือกไฟล์ภาพของคลาส ${c.name}`}
                        onChange={(e) => handleFiles(c.id, e)}
                      />
                    </label>
                    <label className={locked || uploading ? s.uploadDisabled : s.upload}>
                      อัปโหลดโฟลเดอร์
                      <input
                        type="file"
                        multiple
                        disabled={locked || uploading !== null}
                        className={s.fileInput}
                        aria-label={`อัปโหลดโฟลเดอร์ภาพของคลาส ${c.name}`}
                        {...({ webkitdirectory: '' } as Record<string, string>)}
                        onChange={(e) => handleFiles(c.id, e)}
                      />
                    </label>
                    <button
                      type="button"
                      className={s.uploadButton}
                      disabled={locked}
                      aria-label={`นำเข้าจาก Google Drive ให้คลาส ${c.name}`}
                      onClick={() =>
                        setDrive(drive?.classId === c.id ? null : { classId: c.id, url: '', busy: false })
                      }
                    >
                      Google Drive
                    </button>
                  </div>

                  {isUploading && uploading && (
                    <p role="status" className={s.uploadStatus}>
                      กำลังอัปโหลด {uploading.done}/{uploading.total} ไฟล์…
                    </p>
                  )}
                  {uploadErrors[c.id] && (
                    <p role="alert" className={s.uploadError}>
                      {uploadErrors[c.id]}
                    </p>
                  )}

                  {drive?.classId === c.id && (
                    <div className={s.driveBox}>
                      <input
                        type="url"
                        aria-label="ลิงก์ Google Drive"
                        placeholder="วางลิงก์ไฟล์หรือโฟลเดอร์ที่แชร์แบบ “ทุกคนที่มีลิงก์”"
                        value={drive.url}
                        className={f.inputCompact}
                        onChange={(e) => setDrive({ ...drive, url: e.target.value, message: undefined })}
                      />
                      <button
                        type="button"
                        className={btn.primary}
                        disabled={drive.busy || drive.url.trim() === ''}
                        onClick={() => void importFromDrive()}
                      >
                        {drive.busy ? 'กำลังนำเข้า…' : 'นำเข้า'}
                      </button>
                      {drive.message && (
                        <p role="status" className={s.driveMessage}>
                          {drive.message}
                        </p>
                      )}
                    </div>
                  )}

                  {c.images.length > 0 && (
                    <ul className={s.thumbs}>
                      {c.images.slice(0, MAX_THUMBS).map((img) => (
                        <li key={img.id} className={s.thumbWrap}>
                          <img src={api.imageUrl(sid, img.id)} alt={img.name} loading="lazy" className={s.thumb} />
                          {!locked && (
                            <button
                              type="button"
                              className={s.thumbRemove}
                              aria-label={`ลบรูป ${img.name}`}
                              onClick={() => void removeImage(img.id)}
                            >
                              ✕
                            </button>
                          )}
                        </li>
                      ))}
                      {c.images.length > MAX_THUMBS && (
                        <li className={s.thumbMore}>+{c.images.length - MAX_THUMBS}</li>
                      )}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>

          {adding ? (
            <div className={s.addBox}>
              <Field label="ชื่อคลาสใหม่" required error={nameError}>
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  placeholder="เช่น Normal, Porosity, Crack"
                  className={nameError ? f.inputError : f.input}
                  onChange={(e) => {
                    setNewName(e.target.value)
                    setNameError(undefined)
                  }}
                  onKeyDown={handleNameKeyDown}
                />
              </Field>
              <div className={s.addActions}>
                <button type="button" className={btn.ghost} onClick={cancelNewClass}>
                  ยกเลิก
                </button>
                <button type="button" className={btn.primary} onClick={() => void submitNewClass()}>
                  เพิ่มคลาส
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className={s.addClassButton}
              disabled={locked || classes === null}
              onClick={() => setAdding(true)}
            >
              + เพิ่มคลาสใหม่
            </button>
          )}

          {suggestions.length > 0 && (
            <ul className={s.suggestList} aria-label="Suggestion">
              {suggestions.map((sg) => (
                <li key={sg.title} className={s.suggestItem}>
                  <span className={s.suggestIcon} aria-hidden="true">
                    !
                  </span>
                  <div>
                    <p className={s.suggestTitle}>{sg.title}</p>
                    <p className={s.suggestText}>{sg.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ---------- คอลัมน์ 2: การฝึกโมเดล (Training) ---------- */}
        <section className={s.column} aria-label="การฝึกโมเดล (Training)">
          <div className={s.colHead}>
            <h3 className={s.colTitle}>การฝึกโมเดล (Training)</h3>
          </div>

          <div className={s.configCard}>
            <Field label="อัลกอริทึม (Algorithm)">
              <select
                value={config.algorithm}
                disabled={showJob}
                className={f.select}
                onChange={(e) => updateConfig('algorithm', e.target.value as Algorithm)}
              >
                {algorithms.map((a) => (
                  <option key={a.name} value={a.name} disabled={!a.supported} title={a.reason ?? undefined}>
                    {a.label}
                    {a.supported ? '' : ' — ยังไม่รองรับ'}
                  </option>
                ))}
              </select>
            </Field>
            {unsupported.length > 0 && (
              <p className={s.blockReason}>
                {unsupported.map((a) => a.name).join(', ')} ยังฝึกจริงไม่ได้: {unsupported[0].reason}
              </p>
            )}
            <div className={s.configPair}>
              <Field label="Epochs" hint={`1–${MAX_EPOCHS}`}>
                <input
                  type="text"
                  inputMode="numeric"
                  value={config.epochs}
                  disabled={showJob}
                  className={f.input}
                  onChange={(e) => updateConfig('epochs', e.target.value)}
                />
              </Field>
              <Field label="Batch Size" hint={`1–${MAX_BATCH_SIZE}`}>
                <input
                  type="text"
                  inputMode="numeric"
                  value={config.batchSize}
                  disabled={showJob}
                  className={f.input}
                  onChange={(e) => updateConfig('batchSize', e.target.value)}
                />
              </Field>
            </div>
            <Field label="Learning Rate">
              <input
                type="text"
                inputMode="decimal"
                value={config.learningRate}
                disabled={showJob}
                className={f.input}
                onChange={(e) => updateConfig('learningRate', e.target.value)}
              />
            </Field>

            {configNotice && (
              <p role="alert" className={s.notice}>
                {configNotice}
              </p>
            )}
            {startError && (
              <p role="alert" className={s.uploadError}>
                {startError}
              </p>
            )}
            {blockReason && !showJob && <p className={s.blockReason}>{blockReason}</p>}

            {!showJob && (
              <button
                type="button"
                className={`${btn.primary} ${s.full}`}
                disabled={blockReason !== null || starting || uploading !== null}
                onClick={() => void startTraining()}
              >
                ▷ เริ่มฝึกโมเดล
              </button>
            )}
          </div>

          {shownJob && (
            <div className={s.progressCard} aria-label="ความคืบหน้าการฝึก">
              <div className={s.progressHead}>
                <span className={s.progressTitle}>
                  {failed ? 'การฝึกหยุดทำงาน' : finished ? 'ฝึกโมเดลเสร็จแล้ว' : 'กำลังฝึกโมเดล…'}
                </span>
                <span className={s.progressCount}>
                  Epoch {epoch}/{total} · {finished ? 100 : progress}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="ความคืบหน้าการฝึก"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={finished ? 100 : progress}
                className={s.progressTrack}
              >
                <div
                  className={failed ? s.progressBarFailed : s.progressBar}
                  style={{ width: `${finished ? 100 : progress}%` }}
                />
              </div>
              <p className={s.progressMeta}>
                {shownJob.algorithm} · Batch {shownJob.batchSize} · LR {shownJob.learningRate}
                {latest && (
                  <>
                    {' '}
                    · Accuracy {percent(latest.accuracy)} · Loss {latest.loss.toFixed(3)}
                  </>
                )}
              </p>
              <TrainingChart data={history} totalEpochs={total} />

              {failed && (
                <div role="alert" className={s.errorBox}>
                  <p className={s.errorTitle}>ฝึกโมเดลไม่สำเร็จ</p>
                  <p className={s.errorText}>{shownJob.error}</p>
                  <p className={s.errorText}>ระบบหยุดกระบวนการและบันทึก Error Log ไว้ในกิจกรรมของ Station แล้ว</p>
                </div>
              )}

              <div className={s.progressActions}>
                {running ? (
                  <button type="button" className={btn.secondary} onClick={() => void cancelTraining()}>
                    ยกเลิกการฝึก
                  </button>
                ) : (
                  <button type="button" className={btn.secondary} onClick={resetRun}>
                    {failed ? 'ปรับค่าแล้วฝึกใหม่' : 'ฝึกใหม่'}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* ---------- คอลัมน์ 3: ทดสอบโมเดล (Preview) ---------- */}
        <section className={s.column} aria-label="ทดสอบโมเดล (Preview)">
          <div className={s.colHead}>
            <h3 className={s.colTitle}>ทดสอบโมเดล (Preview)</h3>
          </div>

          {!finished ? (
            <p className={s.previewEmpty}>
              เมื่อฝึกโมเดลเสร็จ ระบบจะแสดงผลทดสอบบนภาพตัวอย่างให้ตรวจสอบก่อนเปิดใช้งานที่นี่
            </p>
          ) : !version ? (
            <p className={s.previewEmpty}>กำลังโหลดผลลัพธ์ของโมเดล…</p>
          ) : (
            <div className={s.previewCard}>
              <div className={s.previewBox}>
                {previewUrl ? (
                  <img src={previewUrl} alt="ภาพที่ใช้ทดสอบโมเดล" className={s.previewImage} />
                ) : (
                  <div className={s.previewPlaceholder}>ภาพตัวอย่าง</div>
                )}
                {prediction && topIndex >= 0 && (
                  <span className={s.previewTag}>
                    {prediction.classNames[topIndex]} {percent(prediction.scores[topIndex])}
                  </span>
                )}
              </div>

              <label className={s.upload}>
                เลือกรูปภาพทดสอบ
                <input
                  type="file"
                  accept="image/*"
                  className={s.fileInput}
                  aria-label="เลือกรูปภาพเพื่อทดสอบโมเดล"
                  onChange={handleTestImage}
                />
              </label>
              {testError && (
                <p role="alert" className={s.uploadError}>
                  {testError}
                </p>
              )}
              {predictError && (
                <p role="alert" className={s.uploadError}>
                  {predictError}
                </p>
              )}

              <p className={s.scoreHeading}>ผลการทดสอบ</p>
              {prediction ? (
                <ul className={s.scoreList}>
                  {prediction.classNames.map((name, i) => (
                    <li key={name} className={s.scoreRow}>
                      <span className={i === topIndex ? s.scoreNameTop : s.scoreName}>{name}</span>
                      <span className={s.scoreTrack}>
                        <span
                          className={i === topIndex ? s.scoreBarTop : s.scoreBar}
                          style={{ width: `${(prediction.scores[i] ?? 0) * 100}%` }}
                        />
                      </span>
                      <span className={s.scoreValue}>{percent(prediction.scores[i] ?? 0)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={s.blockReason}>{predictError ? 'ทดสอบโมเดลไม่สำเร็จ' : 'กำลังทดสอบโมเดล…'}</p>
              )}

              <dl className={s.metricGrid}>
                <div className={s.metric}>
                  <dt className={s.metricLabel}>Accuracy</dt>
                  <dd className={s.metricValue}>{percent(version.accuracy)}</dd>
                </div>
                <div className={s.metric}>
                  <dt className={s.metricLabel}>Loss</dt>
                  <dd className={s.metricValue}>{version.loss.toFixed(3)}</dd>
                </div>
              </dl>

              <div className={s.compare}>
                {comparisonBase && accuracyDelta !== null ? (
                  <p>
                    เทียบกับรุ่นที่ใช้งานอยู่ ({comparisonBase.name}: {percent(comparisonBase.accuracy)}) → รุ่นใหม่{' '}
                    {percent(version.accuracy)}{' '}
                    <strong className={accuracyDelta >= 0 ? s.deltaUp : s.deltaDown}>
                      ({accuracyDelta >= 0 ? '+' : ''}
                      {accuracyDelta.toFixed(1)} จุด)
                    </strong>
                  </p>
                ) : (
                  <p>ยังไม่มีรุ่นที่ใช้งานอยู่ให้เปรียบเทียบ รุ่นนี้จะเป็นรุ่นแรกของ Station</p>
                )}
                {previousModels.length > 1 && (
                  <>
                    <button
                      type="button"
                      className={btn.link}
                      aria-expanded={showPrevious}
                      onClick={() => setShowPrevious((v) => !v)}
                    >
                      {showPrevious ? 'ซ่อนรายการรุ่นก่อนหน้า' : 'ดูรายการรุ่นก่อนหน้าทั้งหมด →'}
                    </button>
                    {showPrevious && (
                      <ul className={s.previousList}>
                        {previousModels.map((m) => (
                          <li key={m.id} className={s.previousRow}>
                            <span>{m.name}</span>
                            <span>
                              {percent(m.accuracy)} · {formatDateTime(m.trainedAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>

              <button
                type="button"
                className={`${btn.success} ${s.full}`}
                disabled={confirming}
                onClick={() => void confirmModel()}
              >
                ✓ ยืนยันเปิดใช้งานรุ่นนี้
              </button>
            </div>
          )}
        </section>
      </div>

      {onBack && (
        <div className={s.footer}>
          <button type="button" className={btn.secondary} onClick={onBack}>
            {backLabel}
          </button>
        </div>
      )}
    </div>
  )
}
