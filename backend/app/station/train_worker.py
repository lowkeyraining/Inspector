"""ตัวเทรนโมเดล — รันเป็น subprocess:  python -m app.station.train_worker <job.json>

อ่านพารามิเตอร์จาก job.json แล้วฝึกโมเดลจำแนกภาพบนโครงสร้างโฟลเดอร์ dataset/train และ dataset/val
(โฟลเดอร์ย่อยต่อคลาสชื่อ c000, c001, ... ตามลำดับคลาส) ส่งความคืบหน้าเป็นบรรทัด "@@STATION {json}" ทาง stdout:
  {"event": "epoch", "epoch": n, "epochs": N, "accuracy": 0-1, "loss": x}
  {"event": "done",  "weights": "<path>"}
  {"event": "error", "message": "..."}
"""

import json
import sys
from pathlib import Path

PROTOCOL = "@@STATION "


def emit(event: dict) -> None:
    print(PROTOCOL + json.dumps(event, ensure_ascii=False), flush=True)


def _number(x, default=0.0) -> float:
    try:
        return float(x)
    except (TypeError, ValueError):
        return default


def train_yolov8(job: dict) -> str:
    """YOLOv8 แบบจำแนกภาพ (ultralytics yolov8n-cls) — กำหนด optimizer เองเพื่อให้ learning rate มีผล"""
    from ultralytics import YOLO

    model = YOLO(job["yolov8Weights"])

    def on_epoch_end(trainer):
        metrics = getattr(trainer, "metrics", None) or {}
        loss = metrics.get("val/loss")
        if loss is None:
            try:
                loss = float(trainer.tloss.mean())
            except Exception:  # noqa: BLE001
                loss = 0.0
        emit(
            {
                "event": "epoch",
                "epoch": int(trainer.epoch) + 1,
                "epochs": int(trainer.epochs),
                "accuracy": _number(metrics.get("metrics/accuracy_top1")),
                "loss": _number(loss),
            }
        )

    model.add_callback("on_fit_epoch_end", on_epoch_end)
    kwargs = dict(
        data=job["datasetDir"],
        epochs=job["epochs"],
        batch=job["batchSize"],
        lr0=job["learningRate"],
        optimizer="AdamW",
        imgsz=job["imgsz"],
        project=job["outputDir"],
        name="run",
        exist_ok=True,
        workers=job["workers"],
        plots=False,
        verbose=False,
    )
    if job.get("device"):
        kwargs["device"] = job["device"]
    model.train(**kwargs)

    weights_dir = Path(model.trainer.save_dir) / "weights"
    for name in ("best.pt", "last.pt"):
        if (weights_dir / name).is_file():
            return str(weights_dir / name)
    raise RuntimeError("ฝึกเสร็จแต่ไม่พบไฟล์ Weight")


def train_resnet50(job: dict) -> str:
    """ResNet50 (torchvision) แบบจำแนกภาพ — fine-tune จากน้ำหนัก ImageNet"""
    import torch
    import torchvision
    from torch import nn
    from torch.utils.data import DataLoader
    from torchvision import transforms

    size = job["imgsz"]
    norm = transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])
    train_tf = transforms.Compose(
        [transforms.Resize((size, size)), transforms.RandomHorizontalFlip(), transforms.ToTensor(), norm]
    )
    eval_tf = transforms.Compose([transforms.Resize((size, size)), transforms.ToTensor(), norm])
    root = Path(job["datasetDir"])
    train_ds = torchvision.datasets.ImageFolder(str(root / "train"), train_tf)
    val_ds = torchvision.datasets.ImageFolder(str(root / "val"), eval_tf)
    batch = job["batchSize"]
    workers = job["workers"]
    train_dl = DataLoader(train_ds, batch_size=batch, shuffle=True, num_workers=workers)
    val_dl = DataLoader(val_ds, batch_size=batch, shuffle=False, num_workers=workers)

    device = torch.device(job["device"] or ("cuda" if torch.cuda.is_available() else "cpu"))
    net = torchvision.models.resnet50(weights=torchvision.models.ResNet50_Weights.DEFAULT)
    net.fc = nn.Linear(net.fc.in_features, len(job["classNames"]))
    net.to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=job["learningRate"])
    loss_fn = nn.CrossEntropyLoss()

    best_acc, best_state = -1.0, None
    for epoch in range(1, job["epochs"] + 1):
        net.train()
        for x, y in train_dl:
            if x.shape[0] < 2:  # BatchNorm ต้องมีอย่างน้อย 2 ตัวอย่างต่อ batch
                continue
            x, y = x.to(device), y.to(device)
            opt.zero_grad()
            loss_fn(net(x), y).backward()
            opt.step()

        net.eval()
        correct, total, loss_sum = 0, 0, 0.0
        with torch.no_grad():
            for x, y in val_dl:
                x, y = x.to(device), y.to(device)
                out = net(x)
                loss_sum += float(loss_fn(out, y)) * x.shape[0]
                correct += int((out.argmax(1) == y).sum())
                total += x.shape[0]
        acc = correct / max(total, 1)
        if acc >= best_acc:
            best_acc = acc
            best_state = {k: v.detach().cpu().clone() for k, v in net.state_dict().items()}
        emit(
            {
                "event": "epoch",
                "epoch": epoch,
                "epochs": job["epochs"],
                "accuracy": acc,
                "loss": loss_sum / max(total, 1),
            }
        )

    torch.save(
        {"state_dict": best_state, "class_names": job["classNames"], "arch": "resnet50"}, job["weightsOut"]
    )
    return job["weightsOut"]


def main(job_path: str) -> int:
    job = json.loads(Path(job_path).read_text(encoding="utf-8"))
    algorithm = job["algorithm"]
    try:
        if algorithm == "YOLOv8":
            weights = train_yolov8(job)
        elif algorithm == "ResNet50":
            weights = train_resnet50(job)
        else:
            raise RuntimeError(f"ไม่รองรับการฝึกด้วยอัลกอริทึม {algorithm}")
        # ย้าย/คัดลอก Weight ไปที่ตำแหน่งที่ตัวจัดการรออ่าน
        out = Path(job["weightsOut"])
        if Path(weights).resolve() != out.resolve():
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(Path(weights).read_bytes())
        emit({"event": "done", "weights": str(out)})
        return 0
    except Exception as e:  # noqa: BLE001 — ทุกข้อผิดพลาด (GPU OOM, ไม่มีเน็ตโหลดน้ำหนัก ฯลฯ) ส่งกลับเป็น Error Log
        emit({"event": "error", "message": f"{type(e).__name__}: {e}"})
        return 1


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("usage: python -m app.station.train_worker <job.json>", file=sys.stderr)
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
