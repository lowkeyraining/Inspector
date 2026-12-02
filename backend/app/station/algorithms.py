"""อัลกอริทึมที่เลือกได้ในหน้าฝึกโมเดล (UC5) และสถานะว่าฝึกจริงได้หรือไม่

ชุดข้อมูลของระบบเป็น "ภาพแยกตามคลาส" (ไม่มีกรอบ bounding box) จึงฝึกได้จริงเฉพาะแบบจำแนกภาพ:
  - YOLOv8   -> ultralytics yolov8n-cls (จำแนกภาพ)
  - ResNet50 -> torchvision resnet50 (จำแนกภาพ)
ส่วน YOLOv5 / Faster R-CNN / EfficientDet ต้องการข้อมูลกรอบวัตถุหรือโมเดลที่ไลบรารีที่ใช้อยู่ไม่มี
จึงแสดงในรายการแต่ยังเลือกฝึกไม่ได้ (ระบบจะตอบข้อความชี้แจงแทนการแกล้งฝึก)
"""

_NEEDS_BOX = (
    "ยังไม่รองรับการฝึกจริง: อัลกอริทึมนี้เป็นแบบตรวจจับวัตถุ ต้องมีข้อมูลกรอบ (bounding box) "
    "แต่ชุดข้อมูลของระบบเก็บเป็นภาพแยกตามคลาส"
)

ALGORITHMS = [
    {"name": "YOLOv8", "label": "YOLOv8 (Object Detection)", "supported": True, "reason": None},
    {
        "name": "YOLOv5",
        "label": "YOLOv5 (Object Detection)",
        "supported": False,
        "reason": "ยังไม่รองรับการฝึกจริง: ไลบรารี ultralytics ที่ใช้อยู่ไม่มีโมเดลจำแนกภาพของ YOLOv5",
    },
    {
        "name": "Faster R-CNN",
        "label": "Faster R-CNN (Object Detection)",
        "supported": False,
        "reason": _NEEDS_BOX,
    },
    {
        "name": "EfficientDet",
        "label": "EfficientDet (Object Detection)",
        "supported": False,
        "reason": _NEEDS_BOX,
    },
    {"name": "ResNet50", "label": "ResNet50 (Classification)", "supported": True, "reason": None},
]

_BY_NAME = {a["name"]: a for a in ALGORITHMS}


def get_algorithm(name: str) -> dict | None:
    return _BY_NAME.get(name)
