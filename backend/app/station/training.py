"""งานเทรนโมเดลเบื้องหลัง (UC5/UC6)

เทรนใน subprocess แยก (app/station/train_worker.py) เพื่อ
  - ไม่ให้การเทรนหนัก ๆ หน่วงเซิร์ฟเวอร์ และถ้า GPU/หน่วยความจำพัง ตัว API ไม่ล้มตาม
  - ยกเลิกการฝึกได้จริง (ปิด process)
worker ส่งความคืบหน้าเป็นบรรทัด  "@@STATION {json}"  ทาง stdout ตัวจัดการนี้อ่านแล้วเก็บลงฐานข้อมูล
หน้าเว็บ poll GET /stations/{id}/training เพื่อวาดกราฟ Accuracy/Loss แบบ real-time
"""

import atexit
import json
import os
import shutil
import subprocess
import sys
import threading
from collections import deque
from pathlib import Path
from typing import Callable

from . import validation as v
from .algorithms import get_algorithm
from .db import now_iso
from .errors import ApiError
from .service import StationService, model_name, sha256_file
from .settings import BACKEND_DIR, Settings

PROTOCOL = "@@STATION "
WorkerCommand = Callable[[Path], tuple[list[str], str]]


def default_worker_command(job_file: Path) -> tuple[list[str], str]:
    """คำสั่งรัน worker จริง: python -m app.station.train_worker <job.json> (รันจากโฟลเดอร์ backend/)"""
    return [sys.executable, "-u", "-m", "app.station.train_worker", str(job_file)], str(BACKEND_DIR)


class TrainingManager:
    def __init__(
        self,
        service: StationService,
        settings: Settings,
        worker_command: WorkerCommand = default_worker_command,
    ):
        self.service = service
        self.db = service.db
        self.settings = settings
        self._worker_command = worker_command
        self._lock = threading.Lock()
        self._procs: dict[int, subprocess.Popen] = {}
        self._threads: dict[int, threading.Thread] = {}
        self._cancelled: set[int] = set()
        service.is_training = self.is_running
        self._recover()
        atexit.register(self.shutdown)

    # ---------- สถานะ ----------

    def _recover(self) -> None:
        """เซิร์ฟเวอร์เพิ่งเริ่ม: งานที่ค้างสถานะ running (เซิร์ฟเวอร์ดับกลางทาง) ให้ปิดเป็น failed + Error Log"""
        msg = "การฝึกถูกขัดจังหวะ: เซิร์ฟเวอร์ถูกปิดหรือรีสตาร์ทระหว่างฝึกโมเดล"
        stale = self.db.all("SELECT job_id, station_id FROM training_jobs WHERE status = 'running'")
        for r in stale:
            self.db.execute(
                "UPDATE training_jobs SET status='failed', error=?, finished_at=? WHERE job_id=?",
                (msg, now_iso(), r["job_id"]),
            )
            self.service.log(r["station_id"], "error", f"ฝึกโมเดลไม่สำเร็จ — {msg}")

    def is_running(self, station_id: int) -> bool:
        with self._lock:
            running = set(self._procs)
        if not running:
            return False
        row = self.db.one(
            "SELECT job_id FROM training_jobs WHERE station_id = ? AND status = 'running'", (station_id,)
        )
        return row is not None and row["job_id"] in running

    @staticmethod
    def _job_json(r) -> dict:
        return {
            "id": str(r["job_id"]),
            "stationId": str(r["station_id"]),
            "status": r["status"],
            "algorithm": r["algorithm"],
            "epochs": r["epochs"],
            "batchSize": r["batch_size"],
            "learningRate": r["learning_rate"],
            "epoch": r["epoch"],
            "history": json.loads(r["history"]),
            "error": r["error"],
            "versionId": str(r["version_id"]) if r["version_id"] is not None else None,
            "startedAt": r["started_at"],
            "finishedAt": r["finished_at"],
        }

    def latest(self, station_id: int) -> dict | None:
        self.service._station_row(station_id)
        row = self.db.one(
            "SELECT * FROM training_jobs WHERE station_id = ? ORDER BY job_id DESC LIMIT 1", (station_id,)
        )
        return self._job_json(row) if row else None

    # ---------- เริ่ม / ยกเลิก ----------

    def start(self, station_id: int, body: dict, actor: str) -> dict:
        station = self.service._station_row(station_id)

        name = body.get("algorithm")
        algo = get_algorithm(name) if isinstance(name, str) else None
        if algo is None:
            raise ApiError(422, "ไม่รู้จักอัลกอริทึมที่เลือก")
        if not algo["supported"]:
            raise ApiError(422, f"{algo['name']}: {algo['reason']}")
        epochs = v.positive_int(body.get("epochs"), "Epochs", v.MAX_EPOCHS)
        batch = v.positive_int(body.get("batchSize"), "Batch Size", v.MAX_BATCH_SIZE)
        lr = v.learning_rate(body.get("learningRate"))

        with self.db.transaction():
            busy = self.db.one(
                "SELECT s.station_name FROM training_jobs j JOIN stations s ON s.station_id = j.station_id"
                " WHERE j.status = 'running'"
            )
            if busy is not None:
                raise ApiError(409, f"มีการฝึกโมเดลของ {busy['station_name']} กำลังทำงานอยู่ กรุณารอให้เสร็จก่อน")

            cur = self.db.execute(
                "INSERT INTO training_jobs (station_id, status, algorithm, epochs, batch_size, learning_rate,"
                " started_at) VALUES (?, 'running', ?, ?, ?, ?, ?)",
                (station_id, algo["name"], epochs, batch, lr, now_iso()),
            )
            job_id = cur.lastrowid
            job_dir = self.settings.jobs_dir / str(job_id)
            try:
                class_names, total = self.service.export_dataset(station_id, job_dir / "dataset")
                job_file = job_dir / "job.json"
                job_file.write_text(
                    json.dumps(
                        {
                            "jobId": job_id,
                            "algorithm": algo["name"],
                            "epochs": epochs,
                            "batchSize": batch,
                            "learningRate": lr,
                            "datasetDir": str(job_dir / "dataset"),
                            "outputDir": str(job_dir / "out"),
                            "weightsOut": str(job_dir / "best.pt"),
                            "classNames": class_names,
                            "imgsz": self.settings.imgsz,
                            "device": self.settings.train_device,
                            "workers": self.settings.train_workers,
                            "yolov8Weights": self.settings.yolov8_cls_weights,
                        },
                        ensure_ascii=False,
                    ),
                    encoding="utf-8",
                )
                cmd, cwd = self._worker_command(job_file)
                env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
                proc = subprocess.Popen(
                    cmd,
                    cwd=cwd,
                    env=env,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    bufsize=1,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            except BaseException:
                shutil.rmtree(job_dir, ignore_errors=True)
                raise
            ctx = {
                "actor": actor,
                "station_id": station_id,
                "class_names": class_names,
                "samples": total,
                "algorithm": algo["name"],
                "epochs": epochs,
                "batch": batch,
                "lr": lr,
                "job_dir": job_dir,
                "station_name": station["station_name"],
            }
            with self._lock:
                self._procs[job_id] = proc
            thread = threading.Thread(target=self._pump, args=(job_id, proc, ctx), daemon=True)
            with self._lock:
                self._threads[job_id] = thread
            thread.start()

        return self.latest(station_id)  # type: ignore[return-value]

    def cancel(self, station_id: int) -> dict:
        self.service._station_row(station_id)
        row = self.db.one(
            "SELECT job_id FROM training_jobs WHERE station_id = ? AND status = 'running'", (station_id,)
        )
        with self._lock:
            proc = self._procs.get(row["job_id"]) if row else None
            thread = self._threads.get(row["job_id"]) if row else None
            if row and proc:
                self._cancelled.add(row["job_id"])
        if not row or not proc:
            raise ApiError(409, "ไม่มีการฝึกโมเดลที่กำลังทำงานอยู่")
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        if thread:
            thread.join(timeout=10)
        return self.latest(station_id)  # type: ignore[return-value]

    def shutdown(self) -> None:
        with self._lock:
            procs = list(self._procs.values())
        for p in procs:
            try:
                p.terminate()
            except OSError:
                pass

    # ---------- อ่านผลจาก worker ----------

    def _pump(self, job_id: int, proc: subprocess.Popen, ctx: dict) -> None:
        history: list[dict] = []
        error_msg: str | None = None
        weights: str | None = None
        tail: deque[str] = deque(maxlen=15)
        try:
            for raw in proc.stdout:  # type: ignore[union-attr]
                line = raw.rstrip()
                if not line.startswith(PROTOCOL):
                    if line:
                        tail.append(line)
                    continue
                try:
                    ev = json.loads(line[len(PROTOCOL):])
                except ValueError:
                    continue
                kind = ev.get("event")
                if kind == "epoch":
                    history.append(
                        {
                            "epoch": int(ev.get("epoch", len(history) + 1)),
                            "accuracy": min(1.0, max(0.0, float(ev.get("accuracy") or 0.0))),
                            "loss": max(0.0, float(ev.get("loss") or 0.0)),
                        }
                    )
                    self.db.execute(
                        "UPDATE training_jobs SET epoch = ?, history = ? WHERE job_id = ? AND status = 'running'",
                        (history[-1]["epoch"], json.dumps(history), job_id),
                    )
                elif kind == "error":
                    error_msg = str(ev.get("message") or "")
                elif kind == "done":
                    weights = ev.get("weights")
            rc = proc.wait()
        except Exception as e:  # noqa: BLE001 — ห้ามให้ thread ตายเงียบ ๆ ทำให้งานค้าง running
            rc = -1
            error_msg = error_msg or f"อ่านผลการฝึกไม่สำเร็จ: {e}"
        try:
            self._finish(job_id, rc, history, weights, error_msg, list(tail), ctx)
        except Exception as e:  # noqa: BLE001 — บันทึกผลไม่สำเร็จ ต้องไม่ปล่อยให้งานค้างสถานะ running
            message = f"บันทึกผลการฝึกไม่สำเร็จ: {e}"
            self.db.execute(
                "UPDATE training_jobs SET status='failed', error=?, finished_at=? WHERE job_id=? AND status='running'",
                (message, now_iso(), job_id),
            )
            self.service.log(ctx["station_id"], "error", f"ฝึกโมเดลไม่สำเร็จ — {message}", ctx["actor"])
        finally:
            with self._lock:
                self._procs.pop(job_id, None)
                self._threads.pop(job_id, None)
                self._cancelled.discard(job_id)
            shutil.rmtree(ctx["job_dir"], ignore_errors=True)

    def _finish(self, job_id, rc, history, weights, error_msg, tail, ctx) -> None:
        sid = ctx["station_id"]
        with self._lock:
            cancelled = job_id in self._cancelled
        now = now_iso()

        if cancelled:
            self.db.execute(
                "UPDATE training_jobs SET status='cancelled', finished_at=? WHERE job_id=?", (now, job_id)
            )
            self.service.log(sid, "config", "ยกเลิกการฝึกโมเดล", ctx["actor"])
            return

        weights_ok = bool(weights) and Path(weights).is_file()
        if rc == 0 and weights_ok and history:
            self._create_version(job_id, history, weights, ctx, now)
            return

        # ฝึกไม่สำเร็จ (GPU/อัลกอริทึม Error ฯลฯ) → หยุดและบันทึก Error Log (Activity Diagram ภาพ 13)
        message = error_msg or (tail[-1] if tail else f"กระบวนการฝึกจบการทำงานผิดปกติ (รหัส {rc})")
        self.db.execute(
            "UPDATE training_jobs SET status='failed', error=?, finished_at=? WHERE job_id=?",
            (message, now, job_id),
        )
        self.service.log(sid, "error", f"ฝึกโมเดลไม่สำเร็จ — {message}", ctx["actor"])

    def _create_version(self, job_id, history, weights, ctx, now) -> None:
        sid = ctx["station_id"]
        best = max(history, key=lambda h: (h["accuracy"], h["epoch"]))
        curve = [h["accuracy"] for h in sorted(history, key=lambda h: h["epoch"])]
        with self.db.transaction():
            version_no = self.db.one(
                "SELECT COALESCE(MAX(version_no), 0) + 1 FROM model_versions WHERE station_id = ?", (sid,)
            )[0]
            dest = self.settings.models_dir / str(sid) / f"v{version_no}" / "model.pt"
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(weights, dest)
            cur = self.db.execute(
                "INSERT INTO model_versions (station_id, version_no, trained_by, algorithm, epochs, batch_size,"
                " learning_rate, num_classes, num_samples, accuracy, loss, is_active, trained_at, weight_path,"
                " weight_sha256, weight_size, class_names, curve) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?)",
                (
                    sid,
                    version_no,
                    ctx["actor"],
                    ctx["algorithm"],
                    ctx["epochs"],
                    ctx["batch"],
                    ctx["lr"],
                    len(ctx["class_names"]),
                    ctx["samples"],
                    best["accuracy"],
                    best["loss"],
                    now,
                    dest.relative_to(self.settings.data_dir).as_posix(),
                    sha256_file(dest),
                    dest.stat().st_size,
                    json.dumps(ctx["class_names"], ensure_ascii=False),
                    json.dumps(curve),
                ),
            )
            self.db.execute(
                "UPDATE training_jobs SET status='completed', version_id=?, finished_at=? WHERE job_id=?",
                (cur.lastrowid, now, job_id),
            )
            self.service.log(sid, "model", f"ฝึกโมเดลใหม่ — {model_name(version_no)}", ctx["actor"])
