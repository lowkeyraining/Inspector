"""ฐานข้อมูล SQLite ของส่วน Station — ตารางตาม ERD ในเอกสาร (STATIONS, DEVICES, DEFECT_CLASSES,
DATASET_IMAGES, MODEL_VERSIONS, ACTIVITY_LOGS) เพิ่ม TRAINING_JOBS สำหรับงานเทรนเบื้องหลัง

ใช้ sqlite3 ในไลบรารีมาตรฐาน จึงไม่ต้องเพิ่ม dependency ใหม่ (ไฟล์ฐานข้อมูลอยู่ที่ data/inspector.db)
"""

import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS devices (
    device_id         TEXT PRIMARY KEY,
    camera_name       TEXT NOT NULL,
    pc_name           TEXT NOT NULL,
    last_sync_at      TEXT,
    connection_status TEXT NOT NULL DEFAULT 'online'
);

CREATE TABLE IF NOT EXISTS stations (
    station_id     INTEGER PRIMARY KEY AUTOINCREMENT,
    line_id        INTEGER NOT NULL DEFAULT 1,
    sequence_order INTEGER NOT NULL,
    station_name   TEXT NOT NULL,
    process_name   TEXT NOT NULL,
    camera_id      TEXT NOT NULL REFERENCES devices(device_id),
    cycle_time_sec REAL NOT NULL,
    tolerance_sec  REAL NOT NULL,
    is_active      INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT NOT NULL,
    UNIQUE (line_id, sequence_order)
);

CREATE TABLE IF NOT EXISTS defect_classes (
    class_id     INTEGER PRIMARY KEY AUTOINCREMENT,
    station_id   INTEGER NOT NULL REFERENCES stations(station_id) ON DELETE CASCADE,
    class_name   TEXT NOT NULL COLLATE NOCASE,
    sample_count INTEGER NOT NULL DEFAULT 0,
    UNIQUE (station_id, class_name)
);

CREATE TABLE IF NOT EXISTS dataset_images (
    image_id      INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id      INTEGER NOT NULL REFERENCES defect_classes(class_id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    image_path    TEXT NOT NULL,
    split_type    TEXT,
    uploaded_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS model_versions (
    version_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    station_id    INTEGER NOT NULL REFERENCES stations(station_id) ON DELETE CASCADE,
    version_no    INTEGER NOT NULL,
    trained_by    TEXT NOT NULL,
    algorithm     TEXT NOT NULL,
    epochs        INTEGER NOT NULL,
    batch_size    INTEGER NOT NULL,
    learning_rate REAL NOT NULL,
    num_classes   INTEGER NOT NULL,
    num_samples   INTEGER NOT NULL,
    accuracy      REAL NOT NULL,
    loss          REAL NOT NULL,
    is_active     INTEGER NOT NULL DEFAULT 0,
    was_active    INTEGER NOT NULL DEFAULT 0,   -- เคยถูกกดยืนยันเปิดใช้งานแล้ว (ผลฝึกที่ยังไม่ยืนยัน = 0)
    trained_at    TEXT NOT NULL,
    weight_path   TEXT NOT NULL,
    weight_sha256 TEXT NOT NULL,
    weight_size   INTEGER NOT NULL,
    class_names   TEXT NOT NULL,
    curve         TEXT NOT NULL,
    UNIQUE (station_id, version_no)
);

CREATE TABLE IF NOT EXISTS training_jobs (
    job_id        INTEGER PRIMARY KEY AUTOINCREMENT,
    station_id    INTEGER NOT NULL REFERENCES stations(station_id) ON DELETE CASCADE,
    status        TEXT NOT NULL,
    algorithm     TEXT NOT NULL,
    epochs        INTEGER NOT NULL,
    batch_size    INTEGER NOT NULL,
    learning_rate REAL NOT NULL,
    epoch         INTEGER NOT NULL DEFAULT 0,
    history       TEXT NOT NULL DEFAULT '[]',
    error         TEXT,
    version_id    INTEGER,
    started_at    TEXT NOT NULL,
    finished_at   TEXT
);

CREATE TABLE IF NOT EXISTS activity_logs (
    activity_id INTEGER PRIMARY KEY AUTOINCREMENT,
    station_id  INTEGER NOT NULL REFERENCES stations(station_id) ON DELETE CASCADE,
    actor       TEXT NOT NULL,
    kind        TEXT NOT NULL,
    action      TEXT NOT NULL,
    created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_station ON activity_logs(station_id, activity_id DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_station ON training_jobs(station_id, job_id DESC);
"""

# ทะเบียนกล้องตั้งต้น (ตามภาพ 25 ในเอกสาร) — ใช้เป็นตัวเลือกใน dropdown "เลือกกล้อง"
DEFAULT_DEVICES = [
    ("cam-01", "Camera 01", "PC-LINE-01"),
    ("cam-02", "Camera 02", "PC-LINE-01"),
    ("cam-03", "Camera 03", "PC-LINE-01"),
    ("cam-04", "Camera 04", "PC-LINE-01"),
    ("cam-05", "Camera 05", "PC-LINE-01"),
]


def now_iso() -> str:
    """เวลาปัจจุบันแบบ UTC (ลงท้าย Z) — เบราว์เซอร์แปลงเป็นเวลาท้องถิ่นเอง"""
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class Database:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self._depth = 0
        # autocommit (isolation_level=None) แล้วคุม transaction เอง — เรียกจากหลาย thread ได้ภายใต้ lock
        self.conn = sqlite3.connect(str(path), check_same_thread=False, isolation_level=None)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")
        self.conn.execute("PRAGMA journal_mode = WAL")
        self.conn.executescript(SCHEMA)
        self._seed_devices()

    def _seed_devices(self) -> None:
        with self.lock:
            if self.conn.execute("SELECT COUNT(*) FROM devices").fetchone()[0] == 0:
                now = now_iso()
                self.conn.executemany(
                    "INSERT INTO devices (device_id, camera_name, pc_name, last_sync_at) VALUES (?,?,?,?)",
                    [(d, n, p, now) for d, n, p in DEFAULT_DEVICES],
                )

    def execute(self, sql: str, params: tuple = ()) -> sqlite3.Cursor:
        with self.lock:
            return self.conn.execute(sql, params)

    def all(self, sql: str, params: tuple = ()) -> list[sqlite3.Row]:
        with self.lock:
            return self.conn.execute(sql, params).fetchall()

    def one(self, sql: str, params: tuple = ()) -> sqlite3.Row | None:
        with self.lock:
            return self.conn.execute(sql, params).fetchone()

    @contextmanager
    def transaction(self):
        """BEGIN IMMEDIATE ... COMMIT (ซ้อนกันได้ — ชั้นนอกสุดเป็นตัว commit/rollback)"""
        with self.lock:
            outermost = self._depth == 0
            if outermost:
                self.conn.execute("BEGIN IMMEDIATE")
            self._depth += 1
            try:
                yield self.conn
            except BaseException:
                self._depth -= 1
                if outermost:
                    self.conn.execute("ROLLBACK")
                raise
            else:
                self._depth -= 1
                if outermost:
                    self.conn.execute("COMMIT")

    def close(self) -> None:
        with self.lock:
            self.conn.close()
