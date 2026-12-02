# ส่วน Station (M3 + M4) — backend

API สำหรับหน้า Station: จัดการสถานี (UC1–UC3), ชุดข้อมูลภาพและคลาส (UC4), ตั้งค่า/ฝึกโมเดล/ทดสอบ/สลับรุ่น (UC5–UC6)
แยกเป็นแพ็กเกจของตัวเอง **ไม่แก้ไฟล์เดิมของ backend** (`main.py`, `requirements.txt` ฯลฯ ไม่ถูกแตะ)

## รัน

```powershell
cd backend
uvicorn app.server:app --reload        # แทน app.main:app — เส้นทางเดิม (/health, /stream) ใช้ได้เหมือนเดิม
python -m app.station.seed_demo        # (ไม่บังคับ) สร้าง Station ตัวอย่าง 4 สถานี
python -m unittest discover -s tests   # รันเทสต์ backend
```

`app/server.py` นำแอปเดิมมา mount ส่วน Station เพิ่มที่ `/` ท้ายสุด (route เดิมชนะเสมอ) — ถ้าอยากให้
`uvicorn app.main:app` ใช้ได้เลย ให้เพิ่มสองบรรทัดท้าย `main.py`:
`from .station.api import create_station_app` และ `app.mount("/", create_station_app())`

## เก็บข้อมูลที่ไหน

`backend/data/` (ถูก `.gitignore` ไว้แล้ว): `inspector.db` (SQLite — ตารางตาม ERD ในเอกสาร + `training_jobs`),
`datasets/<station>/<class>/` (รูปชุดข้อมูล), `models/<station>/v<n>/model.pt` (ไฟล์ Weight พร้อม sha256 ตรวจตอนสลับรุ่น)
เปลี่ยนที่ได้ด้วย `INSPECTOR_DATA_DIR` ใช้ sqlite3 ในไลบรารีมาตรฐาน จึงไม่ต้องติดตั้งอะไรเพิ่ม

## เส้นทาง

| Method | Path | หน้าที่ |
|---|---|---|
| GET | `/cameras`, `/algorithms` | ทะเบียนกล้อง / อัลกอริทึม (พร้อมบอกว่าฝึกจริงได้หรือไม่) |
| GET, POST | `/stations` | รายการ / เพิ่ม Station (ลำดับ+ชื่ออัตโนมัติ, สถานะรอฝึกโมเดล) |
| GET, PATCH, DELETE | `/stations/{id}` | รายละเอียด / แก้ไข / ลบ (409 ถ้าเปิดใช้งานหรือกำลังเทรนอยู่) |
| POST | `/stations/{id}/active` | เปิด/ปิดการทำงาน `{isActive}` |
| GET | `/stations/{id}/activity?limit=` | ประวัติกิจกรรมทั้งหมด |
| GET, POST | `/stations/{id}/classes` | คลาส (ชื่อห้ามว่าง/ซ้ำ) |
| PATCH, DELETE | `/stations/{id}/classes/{cid}` | แก้ชื่อ / ลบคลาส |
| POST | `/stations/{id}/classes/{cid}/images?filename=` | อัปโหลดรูป (raw body, ตรวจเนื้อไฟล์ว่าเป็นรูปจริง) |
| POST | `/stations/{id}/classes/{cid}/import-drive` | นำเข้าจากลิงก์ Google Drive |
| GET, DELETE | `/stations/{id}/images/{iid}` | ดู / ลบรูป |
| GET, POST | `/stations/{id}/training` | งานเทรนล่าสุด (poll) / เริ่มเทรน |
| POST | `/stations/{id}/training/cancel` | ยกเลิกการฝึก |
| POST | `/stations/{id}/models/{vid}/activate` | สลับใช้งานรุ่นนี้ (ตรวจไฟล์ Weight ก่อน) |
| POST | `/stations/{id}/models/{vid}/predict?imageId=` | ทดสอบโมเดล (Preview) ด้วยภาพที่อัปโหลดหรือภาพในชุดข้อมูล |

ข้อผิดพลาดตอบเป็น `{"detail": "ข้อความภาษาไทย"}` (404/409/413/415/422)

## การเทรน

เทรนใน subprocess (`train_worker.py`) ส่งความคืบหน้าเป็นบรรทัด `@@STATION {json}` ให้ตัวจัดการอ่านแล้วเก็บลงฐานข้อมูล
ครั้งละ 1 งานทั้งระบบ ยกเลิกได้จริง ถ้าพัง (GPU OOM, โหลดน้ำหนักไม่ได้ ฯลฯ) จะบันทึก Error Log ในกิจกรรมของ Station
ชุดข้อมูลถูกแบ่ง train/val ~80/20 ต่อคลาสอัตโนมัติ

| อัลกอริทึม | สถานะ |
|---|---|
| YOLOv8 | ฝึกจริง — ultralytics `yolov8n-cls` (จำแนกภาพ) น้ำหนักตั้งต้นโหลดอัตโนมัติครั้งแรก หรือชี้ไฟล์เองด้วย `YOLOV8_CLS_WEIGHTS` |
| ResNet50 | ฝึกจริง — torchvision `resnet50` (จำแนกภาพ) โหลดน้ำหนัก ImageNet ครั้งแรก |
| YOLOv5, Faster R-CNN, EfficientDet | **ยังฝึกไม่ได้** — ต้องใช้ข้อมูลกรอบ (bounding box) หรือโมเดลที่ไลบรารีไม่มี ระบบจึงปิดตัวเลือกพร้อมเหตุผล |

ตัวแปรสภาพแวดล้อม: `INSPECTOR_DATA_DIR`, `YOLOV8_CLS_WEIGHTS`, `TRAIN_DEVICE` (`cpu`/`0`), `TRAIN_WORKERS` (ค่าเริ่ม 0),
`TRAIN_IMGSZ` (224), `GOOGLE_API_KEY` (ใช้นำเข้าทั้งโฟลเดอร์ Google Drive ที่แชร์แบบสาธารณะ)
