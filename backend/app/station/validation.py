"""ตรวจข้อมูลที่รับเข้ามา — ข้อความและเงื่อนไขตรงกับฝั่งหน้าเว็บ (lib/stationData.ts) และ Use Case ในเอกสาร"""

import math
from typing import Any

from .errors import ApiError

MAX_EPOCHS = 500
MAX_BATCH_SIZE = 512


def parse_number(value: Any) -> float:
    """ตัวเลข/สตริงตัวเลข -> float; ว่าง ผิดรูปแบบ หรือ bool -> NaN"""
    if isinstance(value, bool) or value is None:
        return math.nan
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        text = value.strip()
        if text == "":
            return math.nan
        try:
            return float(text)
        except ValueError:
            return math.nan
    return math.nan


def _blank(value: Any) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


def require_text(value: Any, label: str) -> str:
    if not isinstance(value, str) or value.strip() == "":
        raise ApiError(422, f"กรุณากรอก{label}")
    return value.strip()


def cycle_time(value: Any) -> float:
    """UC1/UC2: Cycle Time เป็น 0 หรือติดลบ ต้องไม่ให้บันทึก"""
    if _blank(value):
        raise ApiError(422, "กรุณากรอกเวลามาตรฐาน")
    n = parse_number(value)
    if not math.isfinite(n):
        raise ApiError(422, "กรุณาป้อนค่าตัวเลขที่ถูกต้อง")
    if n <= 0:
        raise ApiError(422, "กรุณาป้อนค่าตัวเลขที่ถูกต้อง (เวลามาตรฐานต้องมากกว่า 0 วินาที)")
    return n


def tolerance(value: Any) -> float:
    if _blank(value):
        raise ApiError(422, "กรุณากรอกช่วงที่ยอมรับได้")
    n = parse_number(value)
    if not math.isfinite(n):
        raise ApiError(422, "กรุณากรอกเป็นตัวเลข")
    if n < 0:
        raise ApiError(422, "ช่วงที่ยอมรับได้ต้องไม่ติดลบ")
    return n


def class_name(value: Any) -> str:
    """UC4: ชื่อคลาสต้องไม่ว่าง (ความซ้ำตรวจในฐานข้อมูล)"""
    if not isinstance(value, str) or value.strip() == "":
        raise ApiError(422, "กรุณากรอกชื่อคลาส")
    return value.strip()


def positive_int(value: Any, label: str, maximum: int) -> int:
    n = parse_number(value)
    if not math.isfinite(n) or n != int(n) or n < 1:
        raise ApiError(422, f"{label} ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป")
    if n > maximum:
        raise ApiError(422, f"{label} ต้องไม่เกิน {maximum}")
    return int(n)


def learning_rate(value: Any) -> float:
    n = parse_number(value)
    if not math.isfinite(n) or n <= 0:
        raise ApiError(422, "Learning Rate ต้องมากกว่า 0")
    if n > 1:
        raise ApiError(422, "Learning Rate ต้องไม่เกิน 1")
    return n
