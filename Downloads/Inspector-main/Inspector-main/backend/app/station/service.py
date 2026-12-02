"""ตรรกะหลักของ Station / คลาส / รูปชุดข้อมูล / โมเดล / กิจกรรม — ไม่ผูกกับ HTTP (api.py เป็นตัวเรียก)

ข้อมูลที่คืนเป็น dict แบบ camelCase ตรงกับชนิดข้อมูลฝั่งหน้าเว็บ (frontend/src/lib/stationData.ts)
"""

import hashlib
import json
import shutil
import sqlite3
from pathlib import Path
from typing import Callable

from . import datasets, drive
from . import validation as v
from .db import Database, now_iso
from .errors import ApiError
from .settings import Settings

DEFAULT_ACTOR = "ผู้ดูแลระบบ"
ACTIVITY_PREVIEW = 20


def station_label(order: int) -> str:
    return f"Station {order:02d}"


def model_name(version_no: int) -> str:
    return f"Vision Model v{version_no}"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


class StationService:
    def __init__(self, db: Database, settings: Settings, drive_fetch: Callable = drive.http_get):
        self.db = db
        self.settings = settings
        self.drive_fetch = drive_fetch
        # TrainingManager ตั้งค่าให้ภายหลัง — บอกว่า Station นี้มีงานเทรนกำลังทำงานหรือไม่
        self.is_training: Callable[[int], bool] = lambda station_id: False
        # ตัวทำนายภาพ (inference.Predictor) — ตั้งตอนสร้างแอป
        self.predictor = None

    # ---------- ตัวช่วย ----------

    def _station_row(self, sid: int):
        row = self.db.one("SELECT * FROM stations WHERE station_id = ?", (sid,))
        if row is None:
            raise ApiError(404, "ไม่พบ Station นี้")
        return row

    def _abs(self, rel_path: str) -> Path:
        return self.settings.data_dir / rel_path

    def log(self, sid: int, kind: str, text: str, actor: str = DEFAULT_ACTOR) -> None:
        self.db.execute(
            "INSERT INTO activity_logs (station_id, actor, kind, action, created_at) VALUES (?,?,?,?,?)",
            (sid, actor, kind, text, now_iso()),
        )

    def _weight_ok(self, row) -> bool:
        """ตรวจเร็ว ๆ ตอนแสดงรายการ: ไฟล์ยังอยู่และขนาดตรง (ตรวจ sha256 เต็มตอนสลับใช้งาน)"""
        path = self._abs(row["weight_path"])
        return path.is_file() and path.stat().st_size == row["weight_size"]

    def _model_json(self, r) -> dict:
        return {
            "id": str(r["version_id"]),
            "version": r["version_no"],
            "name": model_name(r["version_no"]),
            "trainedAt": r["trained_at"],
            "algorithm": r["algorithm"],
            "classCount": r["num_classes"],
            "classNames": json.loads(r["class_names"]),
            "sampleCount": r["num_samples"],
            "epochs": r["epochs"],
            "accuracy": r["accuracy"],
            "loss": r["loss"],
            "curve": json.loads(r["curve"]),
            "batchSize": r["batch_size"],
            "learningRate": r["learning_rate"],
            "weightOk": self._weight_ok(r),
            "confirmed": bool(r["was_active"]),
        }

    @staticmethod
    def _activity_json(r) -> dict:
        return {
            "id": str(r["activity_id"]),
            "at": r["created_at"],
            "kind": r["kind"],
            "text": r["action"],
            "actor": r["actor"],
        }

    def _station_json(self, row, models: list, activity: list) -> dict:
        active = next((m for m in models if m["is_active"]), None)
        return {
            "id": str(row["station_id"]),
            "order": row["sequence_order"],
            "name": row["station_name"],
            "process": row["process_name"],
            "cameraId": row["camera_id"],
            "isActive": bool(row["is_active"]),
            "cycleTime": row["cycle_time_sec"],
            "tolerance": row["tolerance_sec"],
            "models": [self._model_json(m) for m in models],
            "activeModelId": str(active["version_id"]) if active else None,
            "activity": [self._activity_json(a) for a in activity],
        }

    # ---------- กล้อง ----------

    def cameras(self) -> list[dict]:
        rows = self.db.all("SELECT * FROM devices ORDER BY device_id")
        return [
            {
                "id": r["device_id"],
                "label": f"{r['camera_name']} - {r['pc_name']}",
                "status": r["connection_status"],
            }
            for r in rows
        ]

    def _require_camera(self, camera_id) -> str:
        if not isinstance(camera_id, str) or camera_id.strip() == "":
            raise ApiError(422, "กรุณาเลือกกล้อง")
        if self.db.one("SELECT 1 FROM devices WHERE device_id = ?", (camera_id,)) is None:
            raise ApiError(422, "ไม่พบกล้องที่เลือกในทะเบียนอุปกรณ์")
        return camera_id

    # ---------- Station (UC1–UC3) ----------

    def list_stations(self) -> list[dict]:
        stations = self.db.all("SELECT * FROM stations ORDER BY sequence_order")
        versions = self.db.all("SELECT * FROM model_versions ORDER BY version_no")
        out = []
        for s in stations:
            models = [m for m in versions if m["station_id"] == s["station_id"]]
            activity = self.db.all(
                "SELECT * FROM activity_logs WHERE station_id = ? ORDER BY activity_id DESC LIMIT ?",
                (s["station_id"], ACTIVITY_PREVIEW),
            )
            out.append(self._station_json(s, models, activity))
        return out

    def get_station(self, sid: int) -> dict:
        row = self._station_row(sid)
        models = self.db.all("SELECT * FROM model_versions WHERE station_id = ? ORDER BY version_no", (sid,))
        activity = self.db.all(
            "SELECT * FROM activity_logs WHERE station_id = ? ORDER BY activity_id DESC LIMIT ?",
            (sid, ACTIVITY_PREVIEW),
        )
        return self._station_json(row, models, activity)

    def activity(self, sid: int, limit: int = 200) -> list[dict]:
        self._station_row(sid)
        limit = max(1, min(limit, 1000))
        rows = self.db.all(
            "SELECT * FROM activity_logs WHERE station_id = ? ORDER BY activity_id DESC LIMIT ?",
            (sid, limit),
        )
        return [self._activity_json(r) for r in rows]

    def create_station(self, body: dict, actor: str) -> dict:
        """UC1: ลำดับในไลน์และชื่อ Station ระบบกำหนดให้เอง บันทึกในสถานะ "รอฝึกโมเดล" (ยังไม่มีโมเดล)"""
        process = v.require_text(body.get("process"), "ชื่อขั้นตอน")
        camera_id = self._require_camera(body.get("cameraId"))
        cycle = v.cycle_time(body.get("cycleTime"))
        tol = v.tolerance(body.get("tolerance"))
        with self.db.transaction():
            order = self.db.one("SELECT COALESCE(MAX(sequence_order), 0) + 1 FROM stations")[0]
            cur = self.db.execute(
                "INSERT INTO stations (sequence_order, station_name, process_name, camera_id,"
                " cycle_time_sec, tolerance_sec, is_active, created_at) VALUES (?,?,?,?,?,?,0,?)",
                (order, station_label(order), process, camera_id, cycle, tol, now_iso()),
            )
            sid = cur.lastrowid
            self.log(sid, "config", "ตั้งค่า Station", actor)
        return self.get_station(sid)

    def update_station(self, sid: int, body: dict, actor: str) -> dict:
        """UC2: แก้ชื่อ/ขั้นตอน/กล้อง/Cycle Time/Tolerance แล้วอัปเดตทันที — ส่งเฉพาะช่องที่ต้องการแก้ได้"""
        row = self._station_row(sid)
        name = v.require_text(body["name"], "ชื่อ Station") if "name" in body else row["station_name"]
        process = v.require_text(body["process"], "ขั้นตอน") if "process" in body else row["process_name"]
        camera_id = self._require_camera(body["cameraId"]) if "cameraId" in body else row["camera_id"]
        cycle = v.cycle_time(body["cycleTime"]) if "cycleTime" in body else row["cycle_time_sec"]
        tol = v.tolerance(body["tolerance"]) if "tolerance" in body else row["tolerance_sec"]

        parts = []
        if name != row["station_name"] or process != row["process_name"]:
            parts.append("แก้ไขชื่อ/ขั้นตอน")
        if cycle != row["cycle_time_sec"] or tol != row["tolerance_sec"]:
            parts.append("ปรับเวลามาตรฐาน")
        if camera_id != row["camera_id"]:
            parts.append("เปลี่ยนกล้อง")

        if parts:
            with self.db.transaction():
                self.db.execute(
                    "UPDATE stations SET station_name=?, process_name=?, camera_id=?,"
                    " cycle_time_sec=?, tolerance_sec=? WHERE station_id=?",
                    (name, process, camera_id, cycle, tol, sid),
                )
                self.log(sid, "config", " + ".join(parts), actor)
        return self.get_station(sid)

    def delete_station(self, sid: int) -> None:
        """UC3: Station ที่กำลังเปิดใช้งานตรวจจับภาพสดอยู่ (หรือกำลังเทรนอยู่) ลบไม่ได้"""
        row = self._station_row(sid)
        if row["is_active"]:
            raise ApiError(
                409,
                f"{row['station_name']} กำลังเปิดใช้งานระบบตรวจจับภาพสดอยู่ "
                "ไม่สามารถลบได้จนกว่าจะปิดการทำงานของ Station นี้",
            )
        if self.is_training(sid):
            raise ApiError(409, f"{row['station_name']} กำลังฝึกโมเดลอยู่ กรุณารอให้เสร็จหรือยกเลิกการฝึกก่อนลบ")
        with self.db.transaction():
            self.db.execute("DELETE FROM stations WHERE station_id = ?", (sid,))
        shutil.rmtree(self.settings.datasets_dir / str(sid), ignore_errors=True)
        shutil.rmtree(self.settings.models_dir / str(sid), ignore_errors=True)

    def set_active(self, sid: int, active: bool, actor: str) -> dict:
        """เปิด/ปิดการทำงานของ Station — เปิดได้เมื่อมีโมเดลที่ใช้งานอยู่และไฟล์ Weight สมบูรณ์"""
        row = self._station_row(sid)
        if bool(row["is_active"]) == active:
            return self.get_station(sid)
        if active:
            model = self.db.one(
                "SELECT * FROM model_versions WHERE station_id = ? AND is_active = 1", (sid,)
            )
            if model is None:
                raise ApiError(409, "ต้องฝึกโมเดลและเปิดใช้งานรุ่นก่อนจึงจะเปิดการทำงานของ Station ได้")
            self._verify_weight(model)
        with self.db.transaction():
            self.db.execute("UPDATE stations SET is_active = ? WHERE station_id = ?", (1 if active else 0, sid))
            self.log(sid, "config", "เปิดใช้งาน Station" if active else "ปิดการทำงาน Station", actor)
        return self.get_station(sid)

    # ---------- คลาสและชุดข้อมูล (UC4) ----------

    def classes(self, sid: int) -> list[dict]:
        self._station_row(sid)
        classes = self.db.all("SELECT * FROM defect_classes WHERE station_id = ? ORDER BY class_id", (sid,))
        images = self.db.all(
            "SELECT i.image_id, i.class_id, i.original_name FROM dataset_images i"
            " JOIN defect_classes c ON c.class_id = i.class_id WHERE c.station_id = ? ORDER BY i.image_id",
            (sid,),
        )
        return [
            {
                "id": str(c["class_id"]),
                "name": c["class_name"],
                "sampleCount": c["sample_count"],
                "images": [
                    {"id": str(i["image_id"]), "name": i["original_name"]}
                    for i in images
                    if i["class_id"] == c["class_id"]
                ],
            }
            for c in classes
        ]

    def _class_row(self, sid: int, cid: int):
        row = self.db.one("SELECT * FROM defect_classes WHERE class_id = ? AND station_id = ?", (cid, sid))
        if row is None:
            raise ApiError(404, "ไม่พบคลาสนี้")
        return row

    def _recount(self, cid: int) -> None:
        self.db.execute(
            "UPDATE defect_classes SET sample_count = (SELECT COUNT(*) FROM dataset_images WHERE class_id = ?)"
            " WHERE class_id = ?",
            (cid, cid),
        )

    def add_class(self, sid: int, name) -> dict:
        self._station_row(sid)
        clean = v.class_name(name)
        try:
            with self.db.transaction():
                cur = self.db.execute(
                    "INSERT INTO defect_classes (station_id, class_name) VALUES (?, ?)", (sid, clean)
                )
        except sqlite3.IntegrityError:
            raise ApiError(409, "ชื่อคลาสนี้ถูกใช้แล้ว") from None
        return next(c for c in self.classes(sid) if c["id"] == str(cur.lastrowid))

    def rename_class(self, sid: int, cid: int, name) -> dict:
        self._class_row(sid, cid)
        clean = v.class_name(name)
        try:
            with self.db.transaction():
                self.db.execute("UPDATE defect_classes SET class_name = ? WHERE class_id = ?", (clean, cid))
        except sqlite3.IntegrityError:
            raise ApiError(409, "ชื่อคลาสนี้ถูกใช้แล้ว") from None
        return next(c for c in self.classes(sid) if c["id"] == str(cid))

    def delete_class(self, sid: int, cid: int) -> None:
        self._class_row(sid, cid)
        with self.db.transaction():
            self.db.execute("DELETE FROM defect_classes WHERE class_id = ?", (cid,))
        shutil.rmtree(self.settings.datasets_dir / str(sid) / str(cid), ignore_errors=True)

    def add_image(self, sid: int, cid: int, filename: str, data: bytes) -> dict:
        """UC4: รับเฉพาะไฟล์รูปภาพจริง (ตรวจจาก magic bytes และเปิดถอดรหัสได้) ไม่งั้นปฏิเสธ 415"""
        self._class_row(sid, cid)
        filename = (filename or "image").strip() or "image"
        if len(data) == 0:
            raise ApiError(422, f"ไฟล์ว่างเปล่า: {filename}")
        if len(data) > self.settings.max_upload_bytes:
            raise ApiError(413, f"ไฟล์ใหญ่เกินกำหนด ({self.settings.max_upload_bytes // (1024 * 1024)} MB): {filename}")
        ext = datasets.validate_image(data, filename)
        with self.db.transaction():
            cur = self.db.execute(
                "INSERT INTO dataset_images (class_id, original_name, image_path, uploaded_at) VALUES (?,?,?,?)",
                (cid, filename, "", now_iso()),
            )
            iid = cur.lastrowid
            rel = f"datasets/{sid}/{cid}/{iid}{ext}"
            path = self._abs(rel)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            self.db.execute("UPDATE dataset_images SET image_path = ? WHERE image_id = ?", (rel, iid))
            self._recount(cid)
        return {"id": str(iid), "name": filename}

    def _image_row(self, sid: int, iid: int):
        row = self.db.one(
            "SELECT i.*, c.station_id FROM dataset_images i JOIN defect_classes c ON c.class_id = i.class_id"
            " WHERE i.image_id = ? AND c.station_id = ?",
            (iid, sid),
        )
        if row is None:
            raise ApiError(404, "ไม่พบรูปนี้")
        return row

    def delete_image(self, sid: int, iid: int) -> None:
        row = self._image_row(sid, iid)
        with self.db.transaction():
            self.db.execute("DELETE FROM dataset_images WHERE image_id = ?", (iid,))
            self._recount(row["class_id"])
        self._abs(row["image_path"]).unlink(missing_ok=True)

    def image_file(self, sid: int, iid: int) -> Path:
        path = self._abs(self._image_row(sid, iid)["image_path"])
        if not path.is_file():
            raise ApiError(404, "ไม่พบไฟล์รูป")
        return path

    def import_drive(self, sid: int, cid: int, url) -> dict:
        """UC4: นำเข้าภาพจากลิงก์ Google Drive (ไฟล์เดี่ยว หรือทั้งโฟลเดอร์เมื่อมี GOOGLE_API_KEY)"""
        self._class_row(sid, cid)
        if not isinstance(url, str) or url.strip() == "":
            raise ApiError(422, "กรุณาใส่ลิงก์ Google Drive")
        kind, ref = drive.parse_drive_url(url.strip())
        key = self.settings.google_api_key
        limit = self.settings.max_upload_bytes
        imported, skipped = 0, []

        if kind == "folder":
            files = drive.list_folder_images(ref, key, self.drive_fetch, self.settings.max_import_images)
            if not files:
                raise ApiError(422, "ไม่พบไฟล์รูปภาพในโฟลเดอร์นี้ (ตรวจสอบว่าแชร์แบบสาธารณะ)")
            for f in files:
                try:
                    data = drive.download_file(f["id"], key, self.drive_fetch, limit)
                    self.add_image(sid, cid, f.get("name") or f"drive-{f['id']}", data)
                    imported += 1
                except ApiError as e:
                    skipped.append(e.detail)
        else:
            data = drive.download_file(ref, key, self.drive_fetch, limit)
            if data[:1] == b"<":
                raise ApiError(422, 'ดาวน์โหลดไม่ได้: ไฟล์ไม่ได้แชร์แบบสาธารณะ (ตั้งเป็น "ทุกคนที่มีลิงก์")')
            self.add_image(sid, cid, drive.file_name(ref, key, self.drive_fetch), data)
            imported = 1
        return {"imported": imported, "skipped": skipped}

    # ---------- โมเดล (UC6) ----------

    def _version_row(self, sid: int, vid: int):
        row = self.db.one("SELECT * FROM model_versions WHERE version_id = ? AND station_id = ?", (vid, sid))
        if row is None:
            raise ApiError(404, "ไม่พบโมเดลรุ่นนี้")
        return row

    def _verify_weight(self, row) -> None:
        """UC6 ข้อ 5: ตรวจความสมบูรณ์ของไฟล์ Weight (มีไฟล์ ขนาดตรง และ sha256 ตรงกับตอนฝึกเสร็จ)"""
        path = self._abs(row["weight_path"])
        ok = (
            path.is_file()
            and path.stat().st_size == row["weight_size"]
            and sha256_file(path) == row["weight_sha256"]
        )
        if not ok:
            raise ApiError(
                409,
                f"ไฟล์ Weight ของ {model_name(row['version_no'])} ไม่สมบูรณ์ "
                "ไม่สามารถสลับใช้งานได้ กรุณาเลือกรุ่นอื่น",
            )

    def activate_model(self, sid: int, vid: int, actor: str) -> dict:
        """สลับโมเดลประมวลผลหลักประจำ Station เป็นรุ่นที่เลือกทันที (ถ้าไฟล์ Weight สมบูรณ์)"""
        self._station_row(sid)
        row = self._version_row(sid, vid)
        self._verify_weight(row)
        if not row["is_active"]:
            with self.db.transaction():
                self.db.execute("UPDATE model_versions SET is_active = 0 WHERE station_id = ?", (sid,))
                self.db.execute(
                    "UPDATE model_versions SET is_active = 1, was_active = 1 WHERE version_id = ?", (vid,)
                )
                self.log(sid, "model", f"เปลี่ยนโมเดลเป็น {model_name(row['version_no'])}", actor)
        return self.get_station(sid)

    def model_weights(self, sid: int, vid: int):
        """-> (แถวโมเดล, path ไฟล์ Weight) สำหรับทำนาย"""
        row = self._version_row(sid, vid)
        path = self._abs(row["weight_path"])
        if not path.is_file():
            raise ApiError(
                409,
                f"ไฟล์ Weight ของ {model_name(row['version_no'])} ไม่สมบูรณ์ ไม่สามารถใช้ทดสอบได้",
            )
        return row, path

    def predict(self, sid: int, vid: int, data: bytes | None, image_id: int | None) -> dict:
        """UC6 ข้อ 3: ทดสอบโมเดลรุ่นนี้บนภาพตัวอย่าง (อัปโหลดภาพมา หรือเลือกภาพจากชุดข้อมูลของ Station)"""
        self._station_row(sid)
        row, weights = self.model_weights(sid, vid)
        if data is None:
            if image_id is None:
                raise ApiError(422, "กรุณาเลือกภาพสำหรับทดสอบโมเดล")
            data = self.image_file(sid, image_id).read_bytes()
        elif len(data) > self.settings.max_upload_bytes:
            raise ApiError(413, "ไฟล์ใหญ่เกินกำหนด")
        datasets.validate_image(data, "ภาพทดสอบ")
        image = datasets.decode_image(data)
        names = json.loads(row["class_names"])
        scores = self.predictor.predict(str(weights), row["algorithm"], len(names), image)
        if len(scores) != len(names):
            raise ApiError(500, "ผลการทำนายมีจำนวนคลาสไม่ตรงกับโมเดล")
        return {"classNames": names, "scores": [round(float(s), 4) for s in scores]}

    # ---------- เตรียมข้อมูลสำหรับเทรน ----------

    def export_dataset(self, sid: int, out_dir: Path) -> tuple[list[str], int]:
        """คัดลอกรูปเป็นโครงสร้าง train/ val/ แยกโฟลเดอร์ต่อคลาส (c000, c001, ...) ตามลำดับคลาส

        คืน (ชื่อคลาสเรียงตามลำดับดัชนี, จำนวนรูปทั้งหมด) — โยน 422 ถ้าคลาส/รูปยังไม่พอ
        """
        classes = self.db.all("SELECT * FROM defect_classes WHERE station_id = ? ORDER BY class_id", (sid,))
        if len(classes) < 2:
            raise ApiError(422, "ต้องมีอย่างน้อย 2 คลาสจึงจะเริ่มฝึกได้")
        names, total = [], 0
        with self.db.transaction():
            for idx, c in enumerate(classes):
                images = self.db.all(
                    "SELECT * FROM dataset_images WHERE class_id = ? ORDER BY image_id", (c["class_id"],)
                )
                if not images:
                    raise ApiError(422, f"คลาส {c['class_name']} ยังไม่มีรูปตัวอย่าง")
                names.append(c["class_name"])
                total += len(images)
                folder = f"c{idx:03d}"
                (out_dir / "train" / folder).mkdir(parents=True, exist_ok=True)
                (out_dir / "val" / folder).mkdir(parents=True, exist_ok=True)
                vals = datasets.val_indices(len(images))
                for i, img in enumerate(images):
                    src = self._abs(img["image_path"])
                    fname = f"{img['image_id']}{src.suffix}"
                    is_val = i in vals
                    if len(images) == 1 or not is_val:
                        shutil.copy2(src, out_dir / "train" / folder / fname)
                    if is_val:
                        shutil.copy2(src, out_dir / "val" / folder / fname)
                    split = "train" if len(images) == 1 or not is_val else "val"
                    self.db.execute("UPDATE dataset_images SET split_type = ? WHERE image_id = ?", (split, img["image_id"]))
        return names, total
