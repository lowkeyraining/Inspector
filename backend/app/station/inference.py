"""ทำนายภาพด้วยโมเดลที่ฝึกแล้ว (ปุ่มทดสอบ Preview) — โหลดไลบรารีหนัก ๆ ตอนใช้งานครั้งแรกเท่านั้น

คืนความน่าจะเป็นรายคลาส เรียงตามดัชนีคลาสของโมเดล (ตรงกับ class_names ที่เก็บไว้ตอนฝึก)
"""

import threading
from collections import OrderedDict

CACHE_SIZE = 2


class Predictor:
    def __init__(self, imgsz: int = 224):
        self.imgsz = imgsz
        self._cache: OrderedDict = OrderedDict()
        self._lock = threading.Lock()

    def _get(self, key, loader):
        with self._lock:
            if key in self._cache:
                self._cache.move_to_end(key)
                return self._cache[key]
        model = loader()
        with self._lock:
            self._cache[key] = model
            while len(self._cache) > CACHE_SIZE:
                self._cache.popitem(last=False)
        return model

    def predict(self, weights_path: str, algorithm: str, class_count: int, image) -> list[float]:
        if algorithm == "YOLOv8":
            return self._predict_yolo(weights_path, image)
        if algorithm == "ResNet50":
            return self._predict_resnet(weights_path, class_count, image)
        raise RuntimeError(f"ไม่รองรับการทำนายด้วยอัลกอริทึม {algorithm}")

    def _predict_yolo(self, path: str, image) -> list[float]:
        from ultralytics import YOLO

        model = self._get(("yolo", path), lambda: YOLO(path))
        result = model.predict(source=image, imgsz=self.imgsz, verbose=False)[0]
        return [float(x) for x in result.probs.data.tolist()]

    def _predict_resnet(self, path: str, class_count: int, image) -> list[float]:
        import cv2
        import torch
        import torchvision

        def load():
            ckpt = torch.load(path, map_location="cpu")
            net = torchvision.models.resnet50(weights=None)
            net.fc = torch.nn.Linear(net.fc.in_features, class_count)
            net.load_state_dict(ckpt["state_dict"])
            return net.eval()

        net = self._get(("resnet50", path), load)
        rgb = cv2.cvtColor(cv2.resize(image, (self.imgsz, self.imgsz)), cv2.COLOR_BGR2RGB)
        x = torch.from_numpy(rgb).float().div(255.0).permute(2, 0, 1)
        mean = torch.tensor([0.485, 0.456, 0.406]).view(3, 1, 1)
        std = torch.tensor([0.229, 0.224, 0.225]).view(3, 1, 1)
        with torch.no_grad():
            probs = torch.softmax(net(((x - mean) / std).unsqueeze(0)), dim=1)[0]
        return [float(p) for p in probs.tolist()]
