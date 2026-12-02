"""ค่าตั้งของส่วน Station — อ่านจาก environment variable (เหมือน app/config.py ของเดิม)"""

import os
from dataclasses import dataclass
from pathlib import Path

# backend/  (โฟลเดอร์ที่มี app/ อยู่ข้างใน)
BACKEND_DIR = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    # ที่เก็บฐานข้อมูล รูปชุดข้อมูล และไฟล์โมเดล — โฟลเดอร์ data/ ถูก .gitignore ไว้แล้ว
    data_dir: Path
    google_api_key: str = ""            # ใช้ลิสต์/ดาวน์โหลดโฟลเดอร์ Google Drive ที่แชร์แบบสาธารณะ
    yolov8_cls_weights: str = "yolov8n-cls.pt"   # น้ำหนักตั้งต้นของ YOLOv8 แบบจำแนกภาพ (โหลดอัตโนมัติครั้งแรก)
    train_device: str = ""              # "" = ให้ ultralytics/torch เลือกเอง (GPU ถ้ามี) หรือระบุ "cpu" / "0"
    train_workers: int = 0              # 0 ปลอดภัยที่สุดบน Windows
    imgsz: int = 224
    max_upload_bytes: int = 20 * 1024 * 1024
    max_import_images: int = 500

    @property
    def db_path(self) -> Path:
        return self.data_dir / "inspector.db"

    @property
    def datasets_dir(self) -> Path:
        return self.data_dir / "datasets"

    @property
    def models_dir(self) -> Path:
        return self.data_dir / "models"

    @property
    def jobs_dir(self) -> Path:
        return self.data_dir / "jobs"

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            data_dir=Path(os.getenv("INSPECTOR_DATA_DIR", str(BACKEND_DIR / "data"))),
            google_api_key=os.getenv("GOOGLE_API_KEY", ""),
            yolov8_cls_weights=os.getenv("YOLOV8_CLS_WEIGHTS", "yolov8n-cls.pt"),
            train_device=os.getenv("TRAIN_DEVICE", ""),
            train_workers=int(os.getenv("TRAIN_WORKERS", "0")),
            imgsz=int(os.getenv("TRAIN_IMGSZ", "224")),
        )
