"""ทดสอบ API ส่วน Station ตาม Use Case 1–6 ในเอกสาร — รันจากโฟลเดอร์ backend/:

    python -m unittest discover -s tests -v

ใช้ Starlette TestClient + worker เทรนจำลอง (tests/fake_train_worker.py) ที่รันเป็น subprocess จริง
จึงทดสอบกลไกงานเบื้องหลัง/ยกเลิก/Error Log ได้ครบ โดยไม่ต้องมี GPU หรือโหลดโมเดลจริง
"""

import io
import json
import sys
import tempfile
import time
import unittest
from pathlib import Path

import cv2
import numpy as np
from starlette.testclient import TestClient

from app.station.api import create_station_app
from app.station.settings import Settings

HERE = Path(__file__).resolve().parent


def fake_worker(job_file: Path):
    return [sys.executable, "-u", str(HERE / "fake_train_worker.py"), str(job_file)], str(HERE)


class FakePredictor:
    def predict(self, weights_path, algorithm, class_count, image):
        base = [1.0 + i for i in range(class_count)]
        top = int(image.mean()) % class_count
        base[top] += 10
        s = sum(base)
        return [b / s for b in base]


def png(seed: int = 0, size: int = 24) -> bytes:
    rng = np.random.default_rng(seed)
    img = rng.integers(0, 255, (size, size, 3), dtype=np.uint8)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


class ApiCase(unittest.TestCase):
    drive_files: dict = {}

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.settings = Settings(data_dir=Path(self._tmp.name), google_api_key="KEY", max_upload_bytes=200_000)
        self.fetched = []

        def fetch(url, max_bytes):
            self.fetched.append(url)
            for needle, data in self.drive_files.items():
                if needle in url:
                    return data
            raise AssertionError(f"ไม่ได้ตั้งค่า drive จำลองสำหรับ {url}")

        self.app = create_station_app(self.settings, predictor=FakePredictor(), worker_command=fake_worker, drive_fetch=fetch)
        self.client = TestClient(self.app)
        self.manager = self.app.state.manager

    def tearDown(self):
        self.manager.shutdown()
        time.sleep(0.1)
        self.app.state.service.db.close()
        self._tmp.cleanup()

    # ---------- ตัวช่วย ----------
    def make_station(self, process="เชื่อม", cycle=4.6, tol=0.6, camera="cam-03"):
        r = self.client.post("/stations", json={"process": process, "cameraId": camera, "cycleTime": cycle, "tolerance": tol})
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def make_class(self, sid, name):
        r = self.client.post(f"/stations/{sid}/classes", json={"name": name})
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def upload(self, sid, cid, data=None, name="a.png"):
        return self.client.post(f"/stations/{sid}/classes/{cid}/images?filename={name}", content=data if data is not None else png())

    def ready_station(self, per_class=3):
        """Station ที่มี 2 คลาส คลาสละ per_class รูป พร้อมเทรน"""
        st = self.make_station()
        sid = st["id"]
        for name in ("ปกติ (Normal)", "รอยร้าว (Crack)"):
            cid = self.make_class(sid, name)["id"]
            for i in range(per_class):
                self.assertEqual(self.upload(sid, cid, png(i + len(name)), f"{name}-{i}.png").status_code, 201)
        return sid

    def train(self, sid, **over):
        body = {"algorithm": "YOLOv8", "epochs": 5, "batchSize": 16, "learningRate": 0.001}
        body.update(over)
        return self.client.post(f"/stations/{sid}/training", json=body)

    def wait_job(self, sid, timeout=20):
        end = time.time() + timeout
        while time.time() < end:
            job = self.client.get(f"/stations/{sid}/training").json()
            if job and job["status"] != "running":
                return job
            time.sleep(0.05)
        self.fail("งานเทรนไม่จบภายในเวลาที่กำหนด")

    def trained_station(self):
        sid = self.ready_station()
        self.assertEqual(self.train(sid).status_code, 201)
        job = self.wait_job(sid)
        self.assertEqual(job["status"], "completed", job)
        return sid, job


class StationCrudTests(ApiCase):
    def test_reference_lists(self):
        cams = self.client.get("/cameras").json()
        self.assertEqual(cams[0], {"id": "cam-01", "label": "Camera 01 - PC-LINE-01", "status": "online"})
        algos = {a["name"]: a for a in self.client.get("/algorithms").json()}
        self.assertEqual(list(algos), ["YOLOv8", "YOLOv5", "Faster R-CNN", "EfficientDet", "ResNet50"])
        self.assertTrue(algos["YOLOv8"]["supported"] and algos["ResNet50"]["supported"])
        self.assertFalse(algos["Faster R-CNN"]["supported"])
        self.assertIn("bounding box", algos["Faster R-CNN"]["reason"])

    def test_uc1_create_pending_station_with_auto_order(self):
        a = self.make_station("ขึ้นรูป", 2.1, 0.3, "cam-01")
        b = self.make_station("เจาะรู", 1.8, 0.2, "cam-02")
        self.assertEqual((a["order"], a["name"]), (1, "Station 01"))
        self.assertEqual((b["order"], b["name"]), (2, "Station 02"))
        self.assertEqual(a["models"], [])
        self.assertIsNone(a["activeModelId"])
        self.assertFalse(a["isActive"])
        self.assertEqual([x["text"] for x in a["activity"]], ["ตั้งค่า Station"])
        self.assertEqual([s["order"] for s in self.client.get("/stations").json()], [1, 2])

    def test_uc1_cycle_time_must_be_positive(self):
        for bad in (0, -2, "0", "abc", None, ""):
            r = self.client.post("/stations", json={"process": "บรรจุ", "cameraId": "cam-01", "cycleTime": bad, "tolerance": 0.4})
            self.assertEqual(r.status_code, 422, bad)
            self.assertIn("detail", r.json())
        r = self.client.post("/stations", json={"process": "บรรจุ", "cameraId": "cam-01", "cycleTime": 0, "tolerance": 0.4})
        self.assertIn("กรุณาป้อนค่าตัวเลขที่ถูกต้อง", r.json()["detail"])
        self.assertEqual(self.client.get("/stations").json(), [])

    def test_uc1_other_validation(self):
        base = {"process": "บรรจุ", "cameraId": "cam-01", "cycleTime": 3, "tolerance": 0.4}
        self.assertEqual(self.client.post("/stations", json={**base, "process": "  "}).status_code, 422)
        self.assertEqual(self.client.post("/stations", json={**base, "cameraId": "cam-99"}).status_code, 422)
        self.assertEqual(self.client.post("/stations", json={**base, "cameraId": ""}).status_code, 422)
        self.assertEqual(self.client.post("/stations", json={**base, "tolerance": -1}).status_code, 422)
        self.assertEqual(self.client.post("/stations", content=b"not json").status_code, 400)
        self.assertEqual(self.client.post("/stations", json=[1]).status_code, 400)

    def test_uc2_update_and_activity_log(self):
        st = self.make_station()
        sid = st["id"]
        r = self.client.patch(f"/stations/{sid}", json={"cycleTime": 5.2, "cameraId": "cam-05"})
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual((body["cycleTime"], body["cameraId"]), (5.2, "cam-05"))
        self.assertEqual(body["activity"][0]["text"], "ปรับเวลามาตรฐาน + เปลี่ยนกล้อง")
        # ไม่มีอะไรเปลี่ยน -> ไม่เพิ่ม log
        n = len(body["activity"])
        same = self.client.patch(f"/stations/{sid}", json={"cycleTime": 5.2}).json()
        self.assertEqual(len(same["activity"]), n)
        renamed = self.client.patch(f"/stations/{sid}", json={"name": "สถานีเชื่อมหลัก", "process": "เชื่อมอาร์ก"}).json()
        self.assertEqual((renamed["name"], renamed["process"]), ("สถานีเชื่อมหลัก", "เชื่อมอาร์ก"))
        self.assertEqual(renamed["activity"][0]["text"], "แก้ไขชื่อ/ขั้นตอน")

    def test_uc2_update_validation_and_missing(self):
        sid = self.make_station()["id"]
        r = self.client.patch(f"/stations/{sid}", json={"cycleTime": 0})
        self.assertEqual(r.status_code, 422)
        self.assertEqual(self.client.get(f"/stations/{sid}").json()["cycleTime"], 4.6)
        self.assertEqual(self.client.patch("/stations/999", json={"cycleTime": 1}).status_code, 404)
        self.assertEqual(self.client.get("/stations/999").status_code, 404)

    def test_uc3_delete_inactive_station_removes_files(self):
        sid = self.ready_station()
        folder = self.settings.datasets_dir / sid
        self.assertTrue(folder.is_dir())
        r = self.client.delete(f"/stations/{sid}")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.client.get("/stations").json(), [])
        self.assertFalse(folder.exists())
        self.assertEqual(self.client.delete(f"/stations/{sid}").status_code, 404)

    def test_uc3_active_station_cannot_be_deleted(self):
        sid, job = self.trained_station()
        self.client.post(f"/stations/{sid}/models/{job['versionId']}/activate")
        self.assertEqual(self.client.post(f"/stations/{sid}/active", json={"isActive": True}).status_code, 200)
        r = self.client.delete(f"/stations/{sid}")
        self.assertEqual(r.status_code, 409)
        self.assertIn("กำลังเปิดใช้งานระบบตรวจจับภาพสดอยู่", r.json()["detail"])
        self.assertEqual(len(self.client.get("/stations").json()), 1)
        off = self.client.post(f"/stations/{sid}/active", json={"isActive": False}).json()
        self.assertFalse(off["isActive"])
        self.assertEqual(off["activity"][0]["text"], "ปิดการทำงาน Station")
        self.assertEqual(self.client.delete(f"/stations/{sid}").status_code, 200)

    def test_cannot_enable_station_without_active_model(self):
        sid = self.make_station()["id"]
        r = self.client.post(f"/stations/{sid}/active", json={"isActive": True})
        self.assertEqual(r.status_code, 409)
        self.assertFalse(self.client.get(f"/stations/{sid}").json()["isActive"])

    def test_activity_endpoint_and_actor_header(self):
        r = self.client.post(
            "/stations",
            json={"process": "บรรจุ", "cameraId": "cam-01", "cycleTime": 3, "tolerance": 0.4},
            headers={"x-actor": "Washi%20Cloud"},
        )
        sid = r.json()["id"]
        logs = self.client.get(f"/stations/{sid}/activity?limit=5").json()
        self.assertEqual(logs[0]["actor"], "Washi Cloud")
        self.assertEqual(self.client.get("/stations/999/activity").status_code, 404)


class DatasetTests(ApiCase):
    def test_uc4_class_rules(self):
        sid = self.make_station()["id"]
        c = self.make_class(sid, "ปกติ (Normal)")
        self.assertEqual((c["name"], c["sampleCount"], c["images"]), ("ปกติ (Normal)", 0, []))
        self.assertEqual(self.client.post(f"/stations/{sid}/classes", json={"name": "   "}).status_code, 422)
        dup = self.client.post(f"/stations/{sid}/classes", json={"name": "ปกติ (NORMAL)"})
        self.assertEqual((dup.status_code, dup.json()["detail"]), (409, "ชื่อคลาสนี้ถูกใช้แล้ว"))
        other = self.make_class(sid, "Crack")
        r = self.client.patch(f"/stations/{sid}/classes/{other['id']}", json={"name": "ปกติ (Normal)"})
        self.assertEqual(r.status_code, 409)
        r = self.client.patch(f"/stations/{sid}/classes/{other['id']}", json={"name": "รอยร้าว (Crack)"})
        self.assertEqual(r.json()["name"], "รอยร้าว (Crack)")
        # ชื่อเดียวกันใน Station อื่นได้
        sid2 = self.make_station("เจาะรู")["id"]
        self.make_class(sid2, "ปกติ (Normal)")
        self.assertEqual(self.client.delete(f"/stations/{sid}/classes/{other['id']}").status_code, 200)
        self.assertEqual([x["name"] for x in self.client.get(f"/stations/{sid}/classes").json()], ["ปกติ (Normal)"])
        self.assertEqual(self.client.delete(f"/stations/{sid}/classes/999").status_code, 404)

    def test_uc4_upload_image_and_serve_back(self):
        sid = self.make_station()["id"]
        cid = self.make_class(sid, "Normal")["id"]
        data = png(7)
        r = self.upload(sid, cid, data, "shot%201.png")
        self.assertEqual((r.status_code, r.json()["name"]), (201, "shot 1.png"))
        iid = r.json()["id"]
        cls = self.client.get(f"/stations/{sid}/classes").json()[0]
        self.assertEqual(cls["sampleCount"], 1)
        self.assertEqual(cls["images"], [{"id": iid, "name": "shot 1.png"}])
        got = self.client.get(f"/stations/{sid}/images/{iid}")
        self.assertEqual((got.status_code, got.content, got.headers["content-type"]), (200, data, "image/png"))
        self.assertEqual(self.client.delete(f"/stations/{sid}/images/{iid}").status_code, 200)
        self.assertEqual(self.client.get(f"/stations/{sid}/classes").json()[0]["sampleCount"], 0)
        self.assertEqual(self.client.get(f"/stations/{sid}/images/{iid}").status_code, 404)

    def test_uc4_reject_non_image_files(self):
        sid = self.make_station()["id"]
        cid = self.make_class(sid, "Normal")["id"]
        for name, payload in (
            ("doc.pdf", b"%PDF-1.4 hello"),
            ("notes.txt", "สวัสดี".encode()),
            ("fake.png", b"this is not a png at all"),
            ("broken.png", b"\x89PNG\r\n\x1a\n" + b"garbage" * 5),
        ):
            r = self.upload(sid, cid, payload, name)
            self.assertEqual(r.status_code, 415, name)
            self.assertIn("รูปแบบไฟล์ไม่ถูกต้อง", r.json()["detail"])
        self.assertEqual(self.upload(sid, cid, b"", "empty.png").status_code, 422)
        self.assertEqual(self.upload(sid, cid, b"x" * 300_000, "big.png").status_code, 413)
        self.assertEqual(self.client.get(f"/stations/{sid}/classes").json()[0]["sampleCount"], 0)
        self.assertEqual(self.upload(sid, 999, png()).status_code, 404)

    def test_uc4_import_from_google_drive(self):
        sid = self.make_station()["id"]
        cid = self.make_class(sid, "Normal")["id"]
        type(self).drive_files = {
            "drive/v3/files?q=": json.dumps(
                {"files": [{"id": "A1", "name": "a.png", "mimeType": "image/png"}, {"id": "B2", "name": "b.png", "mimeType": "image/png"}, {"id": "C3", "name": "n.txt", "mimeType": "text/plain"}]}
            ).encode(),
            "files/A1?alt=media": png(1),
            "files/B2?alt=media": b"not an image",
            "files/F9?alt=media": png(2),
            "files/F9?fields=name": json.dumps({"name": "weld.png"}).encode(),
            "uc?export=download&id=H1": b"<html>sign in</html>",
        }
        r = self.client.post(f"/stations/{sid}/classes/{cid}/import-drive", json={"url": "https://drive.google.com/drive/folders/FOLDER123?usp=sharing"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["imported"], 1)
        self.assertEqual(len(r.json()["skipped"]), 1)
        self.assertIn("รูปแบบไฟล์ไม่ถูกต้อง", r.json()["skipped"][0])
        r = self.client.post(f"/stations/{sid}/classes/{cid}/import-drive", json={"url": "https://drive.google.com/file/d/F9/view"})
        self.assertEqual((r.status_code, r.json()["imported"]), (200, 1))
        self.assertEqual(self.client.get(f"/stations/{sid}/classes").json()[0]["images"][-1]["name"], "weld.png")
        self.assertEqual(self.client.post(f"/stations/{sid}/classes/{cid}/import-drive", json={"url": "https://example.com/x"}).status_code, 422)
        self.assertEqual(self.client.post(f"/stations/{sid}/classes/{cid}/import-drive", json={"url": ""}).status_code, 422)

    def test_drive_public_file_without_api_key_and_private_file(self):
        self.settings = Settings(data_dir=self.settings.data_dir, google_api_key="")
        self.app.state.service.settings = self.settings
        sid = self.make_station()["id"]
        cid = self.make_class(sid, "Normal")["id"]
        type(self).drive_files = {"uc?export=download&id=H1": b"<html>sign in</html>", "uc?export=download&id=OK1": png(3)}
        r = self.client.post(f"/stations/{sid}/classes/{cid}/import-drive", json={"url": "https://drive.google.com/open?id=H1"})
        self.assertEqual(r.status_code, 422)
        self.assertIn("แชร์แบบสาธารณะ", r.json()["detail"])
        r = self.client.post(f"/stations/{sid}/classes/{cid}/import-drive", json={"url": "https://drive.google.com/open?id=OK1"})
        self.assertEqual(r.json()["imported"], 1)
        r = self.client.post(f"/stations/{sid}/classes/{cid}/import-drive", json={"url": "https://drive.google.com/drive/folders/F"})
        self.assertEqual(r.status_code, 400)
        self.assertIn("GOOGLE_API_KEY", r.json()["detail"])


class TrainingTests(ApiCase):
    def test_uc5_validation_before_training(self):
        sid = self.make_station()["id"]
        r = self.train(sid)
        self.assertEqual((r.status_code, r.json()["detail"]), (422, "ต้องมีอย่างน้อย 2 คลาสจึงจะเริ่มฝึกได้"))
        a = self.make_class(sid, "Normal")["id"]
        self.make_class(sid, "Crack")
        self.upload(sid, a)
        r = self.train(sid)
        self.assertEqual((r.status_code, r.json()["detail"]), (422, "คลาส Crack ยังไม่มีรูปตัวอย่าง"))
        sid = self.ready_station()
        for over in ({"epochs": 0}, {"epochs": 501}, {"epochs": 1.5}, {"epochs": -5}, {"batchSize": 0}, {"batchSize": 513}, {"learningRate": 0}, {"learningRate": 2}, {"learningRate": "x"}):
            self.assertEqual(self.train(sid, **over).status_code, 422, over)
        self.assertEqual(self.train(sid, algorithm="Nope").status_code, 422)
        self.assertIsNone(self.client.get(f"/stations/{sid}/training").json())

    def test_uc5_unsupported_algorithms_are_rejected_honestly(self):
        sid = self.ready_station()
        for name in ("YOLOv5", "Faster R-CNN", "EfficientDet"):
            r = self.train(sid, algorithm=name)
            self.assertEqual(r.status_code, 422, name)
            self.assertIn("ยังไม่รองรับการฝึกจริง", r.json()["detail"])

    def test_uc6_train_completes_and_creates_version(self):
        sid, job = self.trained_station()
        self.assertEqual((job["epoch"], job["epochs"], len(job["history"])), (5, 5, 5))
        self.assertAlmostEqual(job["history"][-1]["accuracy"], 0.9, places=3)
        st = self.client.get(f"/stations/{sid}").json()
        self.assertEqual(len(st["models"]), 1)
        m = st["models"][0]
        self.assertEqual((m["name"], m["version"], m["algorithm"], m["classCount"], m["sampleCount"]), ("Vision Model v1", 1, "YOLOv8", 2, 6))
        self.assertEqual((m["epochs"], m["batchSize"], m["learningRate"], m["weightOk"]), (5, 16, 0.001, True))
        self.assertEqual(m["classNames"], ["ปกติ (Normal)", "รอยร้าว (Crack)"])
        self.assertAlmostEqual(m["accuracy"], 0.9, places=3)
        self.assertEqual(len(m["curve"]), 5)
        self.assertEqual(job["versionId"], m["id"])
        self.assertIsNone(st["activeModelId"])  # ต้องกดยืนยันก่อนจึงจะใช้งาน (UC6 ข้อ 4)
        self.assertFalse(m["confirmed"])
        self.assertEqual(st["activity"][0]["text"], "ฝึกโมเดลใหม่ — Vision Model v1")
        self.assertEqual(sorted(p.name for p in self.settings.models_dir.glob("*/*/*")), ["model.pt"])
        self.assertFalse((self.settings.jobs_dir / job["id"]).exists())  # เก็บกวาดโฟลเดอร์งานแล้ว

    def test_dataset_is_split_into_train_and_val(self):
        sid = self.ready_station(per_class=5)
        # ใช้ worker จริงของเทสต์ตรวจโครงสร้าง (มันตรวจ train/val ต่อคลาส) — ผ่านแปลว่า export ถูก
        self.assertEqual(self.train(sid).status_code, 201)
        self.assertEqual(self.wait_job(sid)["status"], "completed")
        splits = [r["split_type"] for r in self.app.state.service.db.all("SELECT split_type FROM dataset_images")]
        self.assertEqual(sorted(set(splits)), ["train", "val"])
        self.assertEqual(splits.count("val"), 2)  # 1 ภาพต่อคลาส จาก 5 ภาพ

    def test_only_one_training_at_a_time_and_station_locked(self):
        sid = self.ready_station()
        sid2 = self.ready_station()
        self.assertEqual(self.train(sid, epochs=60).status_code, 201)
        busy = self.train(sid2)
        self.assertEqual(busy.status_code, 409)
        self.assertIn("กำลังทำงานอยู่", busy.json()["detail"])
        self.assertEqual(self.train(sid).status_code, 409)
        self.assertEqual(self.client.delete(f"/stations/{sid}").status_code, 409)  # กำลังเทรนอยู่ ลบไม่ได้
        self.assertEqual(self.client.get(f"/stations/{sid}/training").json()["status"], "running")
        self.client.post(f"/stations/{sid}/training/cancel")

    def test_cancel_training(self):
        sid = self.ready_station()
        self.train(sid, epochs=200)
        time.sleep(0.3)
        r = self.client.post(f"/stations/{sid}/training/cancel")
        self.assertEqual((r.status_code, r.json()["status"]), (200, "cancelled"))
        st = self.client.get(f"/stations/{sid}").json()
        self.assertEqual(st["models"], [])
        self.assertEqual(st["activity"][0]["text"], "ยกเลิกการฝึกโมเดล")
        self.assertEqual(self.client.post(f"/stations/{sid}/training/cancel").status_code, 409)
        self.assertEqual(self.train(sid).status_code, 201)  # ฝึกใหม่ได้หลังยกเลิก
        self.wait_job(sid)

    def test_gpu_error_stops_and_writes_error_log(self):
        sid = self.ready_station()
        self.assertEqual(self.train(sid, batchSize=128).status_code, 201)
        job = self.wait_job(sid)
        self.assertEqual(job["status"], "failed")
        self.assertIn("CUDA out of memory", job["error"])
        st = self.client.get(f"/stations/{sid}").json()
        self.assertEqual(st["models"], [])
        self.assertEqual(st["activity"][0]["kind"], "error")
        self.assertIn("ฝึกโมเดลไม่สำเร็จ — CUDA out of memory", st["activity"][0]["text"])

    def test_worker_crash_without_error_event(self):
        sid = self.ready_station()
        self.train(sid, learningRate=0.5)
        job = self.wait_job(sid)
        self.assertEqual(job["status"], "failed")
        self.assertIn("Traceback: boom", job["error"])

    def test_stale_running_jobs_are_failed_on_restart(self):
        sid = self.make_station()["id"]
        db = self.app.state.service.db
        db.execute(
            "INSERT INTO training_jobs (station_id, status, algorithm, epochs, batch_size, learning_rate, started_at)"
            " VALUES (?, 'running', 'YOLOv8', 5, 16, 0.001, '2026-01-01T00:00:00Z')",
            (sid,),
        )
        create_station_app(self.settings, predictor=FakePredictor(), worker_command=fake_worker)
        job = self.client.get(f"/stations/{sid}/training").json()
        self.assertEqual(job["status"], "failed")
        self.assertIn("เซิร์ฟเวอร์", job["error"])
        self.assertEqual(self.client.get(f"/stations/{sid}").json()["activity"][0]["kind"], "error")


class ModelTests(ApiCase):
    def test_uc6_activate_switch_versions_and_log(self):
        sid, job1 = self.trained_station()
        self.train(sid)
        job2 = self.wait_job(sid)
        v1, v2 = job1["versionId"], job2["versionId"]
        st = self.client.post(f"/stations/{sid}/models/{v1}/activate").json()
        self.assertEqual(st["activeModelId"], v1)
        self.assertEqual([m["confirmed"] for m in st["models"]], [True, False])
        self.assertEqual(st["activity"][0]["text"], "เปลี่ยนโมเดลเป็น Vision Model v1")
        st = self.client.post(f"/stations/{sid}/models/{v2}/activate").json()
        self.assertEqual((st["activeModelId"], [m["name"] for m in st["models"]]), (v2, ["Vision Model v1", "Vision Model v2"]))
        n = len(st["activity"])
        again = self.client.post(f"/stations/{sid}/models/{v2}/activate").json()  # รุ่นเดิมซ้ำ ไม่เพิ่ม log
        self.assertEqual(len(again["activity"]), n)
        self.assertEqual(self.client.post(f"/stations/{sid}/models/999/activate").status_code, 404)

    def test_uc6_incomplete_weight_file_cannot_be_activated(self):
        sid, job = self.trained_station()
        vid = job["versionId"]
        path = next(self.settings.models_dir.glob("*/*/model.pt"))
        # ไฟล์ขนาดเท่าเดิมแต่เนื้อหาเสียหาย -> ตรวจ sha256 เจอ
        data = bytearray(path.read_bytes())
        data[10] ^= 0xFF
        path.write_bytes(bytes(data))
        r = self.client.post(f"/stations/{sid}/models/{vid}/activate")
        self.assertEqual(r.status_code, 409)
        self.assertIn("ไฟล์ Weight ของ Vision Model v1 ไม่สมบูรณ์", r.json()["detail"])
        self.assertIsNone(self.client.get(f"/stations/{sid}").json()["activeModelId"])
        # ไฟล์หาย/ขนาดไม่ตรง -> weightOk=false ในรายการ
        path.write_bytes(b"short")
        self.assertFalse(self.client.get(f"/stations/{sid}").json()["models"][0]["weightOk"])
        path.unlink()
        self.assertFalse(self.client.get(f"/stations/{sid}").json()["models"][0]["weightOk"])
        self.assertEqual(self.client.post(f"/stations/{sid}/models/{vid}/activate").status_code, 409)

    def test_uc6_preview_prediction(self):
        sid, job = self.trained_station()
        vid = job["versionId"]
        cls = self.client.get(f"/stations/{sid}/classes").json()
        iid = cls[0]["images"][0]["id"]
        r = self.client.post(f"/stations/{sid}/models/{vid}/predict?imageId={iid}")
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertEqual(body["classNames"], ["ปกติ (Normal)", "รอยร้าว (Crack)"])
        self.assertAlmostEqual(sum(body["scores"]), 1.0, places=2)
        r2 = self.client.post(f"/stations/{sid}/models/{vid}/predict", content=png(99))
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(self.client.post(f"/stations/{sid}/models/{vid}/predict", content=b"%PDF-1.4").status_code, 415)
        self.assertEqual(self.client.post(f"/stations/{sid}/models/{vid}/predict").status_code, 422)
        self.assertEqual(self.client.post(f"/stations/{sid}/models/999/predict", content=png()).status_code, 404)
        self.assertEqual(self.client.post(f"/stations/{sid}/models/{vid}/predict?imageId=999").status_code, 404)

    def test_enable_station_after_activating_model(self):
        sid, job = self.trained_station()
        self.assertEqual(self.client.post(f"/stations/{sid}/active", json={"isActive": True}).status_code, 409)
        self.client.post(f"/stations/{sid}/models/{job['versionId']}/activate")
        st = self.client.post(f"/stations/{sid}/active", json={"isActive": True}).json()
        self.assertTrue(st["isActive"])
        self.assertEqual(st["activity"][0]["text"], "เปิดใช้งาน Station")


if __name__ == "__main__":
    unittest.main()
