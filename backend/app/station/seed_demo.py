"""สร้าง Station ตัวอย่าง 4 สถานี (ขึ้นรูป/เจาะรู/เชื่อม/พ่นสี) ให้หน้า Station มีข้อมูลเริ่มต้นไว้ลองใช้

    python -m app.station.seed_demo

ทำเฉพาะเมื่อยังไม่มี Station เลย — ทุกสถานีอยู่ในสถานะ "รอฝึกโมเดล" (โมเดลต้องฝึกจริงผ่านหน้า Station)
"""

from .db import Database
from .service import StationService
from .settings import Settings

DEMO = [
    ("ขึ้นรูป", "cam-01", 2.1, 0.3),
    ("เจาะรู", "cam-02", 1.8, 0.2),
    ("เชื่อม", "cam-03", 4.6, 0.6),
    ("พ่นสี", "cam-04", 3.0, 0.4),
]


def main() -> None:
    settings = Settings.from_env()
    service = StationService(Database(settings.db_path), settings)
    if service.list_stations():
        print("มี Station อยู่แล้ว — ไม่สร้างข้อมูลตัวอย่างซ้ำ")
        return
    for process, camera, cycle, tol in DEMO:
        service.create_station(
            {"process": process, "cameraId": camera, "cycleTime": cycle, "tolerance": tol}, "seed"
        )
    print(f"สร้าง Station ตัวอย่าง {len(DEMO)} สถานีแล้ว ที่ {settings.db_path}")


if __name__ == "__main__":
    main()
