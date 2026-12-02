"""worker จำลองสำหรับเทสต์ — พูด protocol เดียวกับ app/station/train_worker.py แต่ไม่ฝึกจริง

พฤติกรรมพิเศษ (เพื่อทดสอบเส้นทางผิดพลาด):
  batchSize > 100  -> ส่ง error (จำลอง GPU Out of Memory)
  learningRate == 0.5 -> ตายเงียบ ๆ ด้วย exit code 3 โดยไม่ส่ง error event
"""

import json
import sys
import time
from pathlib import Path

P = "@@STATION "


def emit(e):
    print(P + json.dumps(e, ensure_ascii=False), flush=True)


job = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
root = Path(job["datasetDir"])

# ตรวจโครงสร้างชุดข้อมูลที่ backend เตรียมให้: train/ และ val/ มีโฟลเดอร์ต่อคลาส c000.. และมีรูป
for split in ("train", "val"):
    for i, _ in enumerate(job["classNames"]):
        folder = root / split / f"c{i:03d}"
        if not folder.is_dir() or not any(folder.iterdir()):
            emit({"event": "error", "message": f"ชุดข้อมูลไม่ครบ: {split}/c{i:03d}"})
            sys.exit(1)

if job["batchSize"] > 100:
    emit({"event": "error", "message": "CUDA out of memory (จำลอง)"})
    sys.exit(1)
if job["learningRate"] == 0.5:
    print("Traceback: boom", flush=True)
    sys.exit(3)

n = job["epochs"]
for e in range(1, n + 1):
    time.sleep(job.get("_delay", 0.05))
    emit({"event": "epoch", "epoch": e, "epochs": n, "accuracy": 0.5 + 0.4 * e / n, "loss": 1.0 - 0.8 * e / n})

Path(job["weightsOut"]).write_bytes(b"FAKE-WEIGHTS-" + bytes(range(200)))
emit({"event": "done", "weights": job["weightsOut"]})
