// className ทั้งหมดของหน้า Station — แยกจาก styles.ts เพื่อไม่ไปแตะไฟล์ที่หน้าอื่นใช้ร่วมกัน
// ค่าสีอ้าง token ใน src/index.css (@theme) เท่านั้น ห้ามใส่ hex ตรง ๆ

export const btn = {
  primary:
    'inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-surface transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50',
  secondary:
    'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink-body transition-colors hover:border-brand-border hover:text-brand disabled:cursor-not-allowed disabled:opacity-50',
  soft: 'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand-soft px-4 py-2 text-sm font-medium text-brand transition-colors hover:bg-brand hover:text-surface has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40',
  ghost:
    'inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-medium text-ink-muted transition-colors hover:bg-subtle hover:text-ink',
  link: 'text-sm font-medium text-brand hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline',
  linkMuted: 'text-sm font-medium text-ink-muted hover:underline',
  linkDanger: 'text-sm font-medium text-alert hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline',
  success:
    'inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-surface transition-colors hover:bg-emerald-700',
  danger:
    'inline-flex items-center justify-center rounded-lg bg-alert px-4 py-2 text-sm font-medium text-surface transition-colors hover:bg-alert/90',
} as const

export const modal = {
  overlay: 'fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-ink/40 p-4',
  panel: 'w-full rounded-2xl bg-surface shadow-xl',
  size: {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-2xl',
    xl: 'max-w-3xl',
    xxl: 'max-w-6xl',
  },
  header: 'flex items-center justify-between gap-4 border-b border-line px-6 py-4',
  title: 'text-base font-semibold text-ink',
  close:
    'grid size-8 place-items-center rounded-full bg-subtle text-xs text-ink-muted transition-colors hover:bg-brand-soft hover:text-brand',
  body: 'px-6 py-5',
} as const

const inputBase =
  'mt-1.5 block w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/60 focus:outline-none focus:ring-2'

export const form = {
  field: 'min-w-0',
  label: 'block text-sm font-medium text-ink-body',
  required: 'text-alert',
  error: 'mt-1 text-xs text-alert',
  hint: 'mt-1 text-xs text-ink-muted',
  input: `${inputBase} border-brand-border/70 focus:border-brand focus:ring-brand/20`,
  inputError: `${inputBase} border-alert focus:border-alert focus:ring-alert/20`,
  inputReadOnly: `${inputBase} cursor-not-allowed border-line bg-subtle text-ink-muted focus:ring-0`,
  inputCompact:
    'block w-full rounded-lg border border-brand-border/70 bg-surface px-2.5 py-1.5 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20',
  inputErrorCompact:
    'block w-full rounded-lg border border-alert bg-surface px-2.5 py-1.5 text-sm text-ink focus:border-alert focus:outline-none focus:ring-2 focus:ring-alert/20',
  select: `${inputBase} border-brand-border/70 focus:border-brand focus:ring-brand/20`,
  selectError: `${inputBase} border-alert focus:border-alert focus:ring-alert/20`,
} as const

export const stationList = {
  wrap: 'space-y-4',
  toolbar: 'flex justify-end',
  tableWrap: 'overflow-x-auto rounded-xl border border-line bg-surface shadow-sm',
  table: 'w-full min-w-[40rem] text-left text-sm',
  headRow: 'bg-subtle text-xs text-ink-muted',
  th: 'px-5 py-3 font-medium',
  thRight: 'px-5 py-3 text-right font-medium',
  body: 'divide-y divide-line',
  row: 'cursor-pointer text-ink transition-colors hover:bg-subtle/60',
  tdOrder: 'px-5 py-4 font-semibold tabular-nums text-ink',
  td: 'px-5 py-4 tabular-nums',
  tdActions: 'px-5 py-4',
  actions: 'flex items-center justify-end gap-4',
  badge:
    'inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 text-xs text-brand',
  badgeName: 'font-semibold',
  badgeDivider: 'text-brand-border',
  pendingBadge:
    'inline-flex items-center rounded-full bg-subtle px-3 py-1 text-xs text-ink-muted',
} as const

export const deleteModal = {
  text: 'text-sm text-ink',
  note: 'mt-2 text-sm text-ink-muted',
  warning: 'rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700',
  actions: 'mt-6 flex justify-end gap-2',
} as const

export const wizard = {
  stepper: 'mb-5 flex items-center justify-between gap-2',
  stepItem: 'flex flex-1 items-center gap-2 last:flex-none',
  stepDot: {
    done: 'grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-xs text-brand',
    current: 'grid size-7 shrink-0 place-items-center rounded-full bg-brand text-xs text-surface',
    todo: 'grid size-7 shrink-0 place-items-center rounded-full bg-subtle text-xs text-ink-muted',
  },
  stepLabel: {
    done: 'text-xs text-brand',
    current: 'text-xs font-medium text-brand',
    todo: 'text-xs text-ink-muted',
  },
  line: 'mx-1 h-px flex-1 bg-line',
  lineDone: 'mx-1 h-px flex-1 bg-brand-border',
  form: 'space-y-4',
  fieldset: 'space-y-2',
  legend: 'text-sm font-medium text-ink-body',
  pair: 'grid gap-3 sm:grid-cols-2',
  actionsBetween: 'flex flex-wrap items-center justify-between gap-2 pt-2',
  actionsGroup: 'flex flex-wrap items-center justify-end gap-2',
  saveError: 'rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700',
  savedNotice: 'mb-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700',
  done: 'flex flex-col items-center text-center',
  doneIcon: 'grid size-12 place-items-center rounded-full bg-brand-soft text-xl text-brand',
  doneTitle: 'mt-3 text-base font-semibold text-ink',
  doneText: 'mt-1 text-sm text-ink-muted',
  summary: 'mt-5 w-full divide-y divide-line rounded-xl border border-line text-left text-sm',
  summaryRow: 'flex items-baseline justify-between gap-4 px-4 py-2.5 text-ink-muted [&>dd]:text-right [&>dd]:text-ink',
  doneActions: 'mt-6 flex w-full justify-end gap-2',
} as const

export const trainingPanel = {
  root: 'space-y-4',
  columns: 'grid gap-4 lg:grid-cols-3',
  column: 'min-w-0 space-y-3',
  colHead: 'flex items-center gap-2',
  colTitle: 'text-sm font-semibold text-ink',
  colBadge: 'rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium tabular-nums text-brand',
  full: 'w-full',

  classList: 'space-y-3',
  classCard: 'rounded-xl border border-line bg-surface p-3',
  classHead: 'flex items-start justify-between gap-2',
  classTitle: 'min-w-0',
  className: 'block truncate text-sm font-semibold text-ink',
  classCount: 'block text-xs text-ink-muted tabular-nums',
  classTools: 'flex shrink-0 items-center gap-3',
  renameBox: 'w-full space-y-1.5',
  renameActions: 'flex gap-3',
  uploadRow: 'mt-3 flex flex-wrap gap-2',
  upload:
    'inline-flex cursor-pointer items-center justify-center rounded-lg bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand transition-colors hover:bg-brand hover:text-surface has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40',
  uploadDisabled:
    'inline-flex cursor-not-allowed items-center justify-center rounded-lg bg-subtle px-3 py-1.5 text-xs font-medium text-ink-muted opacity-60',
  uploadButton:
    'inline-flex items-center justify-center rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-body transition-colors hover:border-brand-border hover:text-brand disabled:cursor-not-allowed disabled:opacity-60',
  fileInput: 'sr-only',
  uploadError: 'mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700',
  uploadStatus: 'mt-2 text-xs text-ink-muted tabular-nums',
  driveBox: 'mt-2 space-y-2 rounded-lg bg-subtle p-2',
  driveMessage: 'text-xs text-ink-body',
  thumbs: 'mt-3 flex flex-wrap gap-2',
  thumbWrap: 'relative',
  thumb: 'size-12 rounded-lg border border-line object-cover',
  thumbRemove:
    'absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-ink-muted text-[10px] text-surface hover:bg-alert',
  thumbMore: 'grid size-12 place-items-center rounded-lg bg-subtle text-xs text-ink-muted',
  addBox: 'rounded-xl border border-dashed border-brand-border bg-surface p-3',
  addActions: 'mt-3 flex justify-end gap-2',
  addClassButton:
    'w-full rounded-xl border border-dashed border-brand-border py-2.5 text-sm font-medium text-brand transition-colors hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50',

  suggestList: 'space-y-3 rounded-xl border border-line bg-surface p-3',
  suggestItem: 'flex gap-3',
  suggestIcon:
    'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-amber-100 text-xs font-bold text-amber-700',
  suggestTitle: 'text-sm font-medium text-ink',
  suggestText: 'text-sm text-ink-muted',

  configCard: 'space-y-3 rounded-xl border border-line bg-surface p-4',
  configPair: 'grid grid-cols-2 gap-3',
  notice: 'rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700',
  blockReason: 'text-xs text-ink-muted',

  progressCard: 'space-y-2 rounded-xl border border-line bg-surface p-4',
  progressHead: 'flex items-baseline justify-between gap-3',
  progressTitle: 'text-sm font-semibold text-ink',
  progressCount: 'text-xs text-ink-muted tabular-nums',
  progressTrack: 'h-2.5 w-full overflow-hidden rounded-full bg-subtle',
  progressBar: 'h-full rounded-full bg-brand transition-[width] duration-100',
  progressBarFailed: 'h-full rounded-full bg-alert transition-[width] duration-100',
  progressMeta: 'text-xs text-ink-muted tabular-nums',
  chartBox: 'mt-1 h-52',
  errorBox: 'rounded-lg bg-rose-50 px-3 py-2',
  errorTitle: 'text-sm font-semibold text-rose-700',
  errorText: 'mt-0.5 text-xs text-rose-700',
  progressActions: 'flex justify-end',

  previewEmpty: 'rounded-xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-ink-muted',
  previewCard: 'space-y-3 rounded-xl border border-line bg-surface p-4',
  previewBox: 'relative aspect-video overflow-hidden rounded-lg bg-subtle',
  previewImage: 'size-full object-cover',
  previewPlaceholder: 'grid size-full place-items-center px-3 text-center text-xs text-ink-muted',
  previewTag:
    'absolute bottom-2 left-2 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-medium text-ink shadow-sm',
  scoreHeading: 'text-xs font-medium text-ink-muted',
  scoreList: 'space-y-2',
  scoreRow: 'grid grid-cols-[minmax(0,6rem)_1fr_3rem] items-center gap-2 text-xs',
  scoreName: 'truncate text-ink-muted',
  scoreNameTop: 'truncate font-semibold text-ink',
  scoreTrack: 'block h-2 w-full overflow-hidden rounded-full bg-subtle',
  scoreBar: 'block h-full rounded-full bg-ink-muted/50',
  scoreBarTop: 'block h-full rounded-full bg-brand',
  scoreValue: 'text-right text-ink tabular-nums',
  metricGrid: 'grid grid-cols-2 gap-2',
  metric: 'rounded-lg bg-subtle px-3 py-2',
  metricLabel: 'text-xs text-ink-muted',
  metricValue: 'mt-0.5 text-base font-semibold text-ink tabular-nums',
  compare: 'space-y-1 rounded-lg bg-brand-soft px-3 py-2 text-xs text-ink-body',
  deltaUp: 'font-semibold text-emerald-700',
  deltaDown: 'font-semibold text-rose-700',
  previousList: 'divide-y divide-line rounded-lg bg-surface',
  previousRow: 'flex justify-between gap-2 px-2 py-1.5 text-xs text-ink-body tabular-nums',

  footer: 'flex justify-start',
} as const

export const editModal = {
  grid: 'grid gap-4 sm:grid-cols-2',
  wide: 'sm:col-span-2',
  actionsSplit: 'mt-6 flex items-center justify-between gap-2',
  actions: 'flex justify-end gap-2',
} as const

export const changeModel = {
  empty: 'rounded-lg bg-subtle px-3 py-6 text-center text-sm text-ink-muted',
  error: 'mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700',
  list: 'space-y-2',
  option:
    'flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 transition-colors hover:border-brand-border has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40',
  optionSelected:
    'flex cursor-pointer items-center gap-3 rounded-xl border border-brand bg-brand-soft px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40',
  radio: 'sr-only',
  dot: 'size-4 shrink-0 rounded-full border border-brand-border bg-surface',
  dotSelected: 'size-4 shrink-0 rounded-full border-[5px] border-brand bg-surface',
  optionText: 'min-w-0 flex-1',
  optionName: 'block text-sm font-semibold text-ink',
  optionMeta: 'block text-xs text-ink-muted',
  activeBadge:
    'shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700',
  newBox: 'mt-4 space-y-2 rounded-xl bg-brand-soft p-4',
  newTitle: 'text-sm font-medium text-brand',
  newText: 'text-xs text-ink-muted',
  newButton:
    'w-full rounded-lg bg-surface px-3 py-2 text-sm font-medium text-brand transition-colors hover:bg-brand hover:text-surface',
  actions: 'mt-5 flex justify-end gap-2',
} as const

export const stationDetail = {
  wrap: 'space-y-6',
  breadcrumb: 'flex items-center gap-2 text-sm',
  crumbLink: 'text-ink-muted transition-colors hover:text-brand',
  crumbSep: 'text-ink-muted',
  crumbCurrent: 'font-medium text-ink',
  topGrid: 'grid gap-6 lg:grid-cols-2',
  card: 'rounded-xl border border-line bg-surface p-5 shadow-sm',
  cardHead: 'mb-4 flex items-center justify-between gap-3',
  cardTitle: 'text-sm font-semibold text-ink',
  infoGrid: 'grid grid-cols-2 gap-x-6 gap-y-4',
  infoLabel: 'text-xs text-ink-muted',
  infoValue: 'mt-0.5 text-sm font-semibold text-ink',
  infoWide: 'col-span-2',
  activeBadge:
    'shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700',
  pendingBadge: 'shrink-0 rounded-full bg-subtle px-2.5 py-0.5 text-xs text-ink-muted',
  modelName: 'text-xl font-semibold text-brand',
  modelMeta: 'mt-1 text-sm text-ink-muted',
  modelActions: 'mt-4 flex flex-wrap justify-end gap-2',
  activityEmpty: 'text-sm text-ink-muted',
  activityList: 'divide-y divide-line',
  activityRow: 'flex items-center gap-3 py-2.5 text-sm text-ink first:pt-0 last:pb-0',
  dotModel: 'size-2 shrink-0 rounded-full bg-brand',
  dotConfig: 'size-2 shrink-0 rounded-full bg-ink-muted',
  dotError: 'size-2 shrink-0 rounded-full bg-alert',
  activityError: 'text-alert',
  statusRow: 'mt-1 flex flex-wrap items-center gap-3',
  statusHint: 'text-xs text-ink-muted',
  statusError: 'mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700',
} as const

export const modelHistory = {
  wrap: 'space-y-6',
  back: 'text-sm font-medium text-brand hover:underline',
  error: 'rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700',
  activeBadge:
    'shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700',
  tableWrap: 'overflow-x-auto rounded-xl border border-line bg-surface shadow-sm',
  table: 'w-full min-w-[48rem] text-left text-sm',
  headRow: 'bg-subtle text-xs text-ink-muted',
  th: 'px-4 py-3 font-medium',
  thRight: 'px-4 py-3 text-right font-medium',
  body: 'divide-y divide-line',
  row: 'text-ink-body',
  tdStrong: 'px-4 py-3 font-medium text-ink',
  td: 'px-4 py-3 tabular-nums',
  tdAccuracy: 'px-4 py-3 font-semibold tabular-nums text-ink',
  archivedBadge: 'rounded-full bg-subtle px-2.5 py-0.5 text-xs text-ink-muted',
  tdRight: 'px-4 py-3 text-right',
  dash: 'text-ink-muted',
} as const
