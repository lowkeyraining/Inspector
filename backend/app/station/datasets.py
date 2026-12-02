"""ไฟล์รูปในชุดข้อมูล — ตรวจว่าเป็นรูปภาพจริง (UC4 exception 2) และแบ่ง train/val สำหรับการเทรน"""

import cv2
import numpy as np

from .errors import ApiError

SUPPORTED = "JPG, PNG, BMP, WEBP, TIFF"


def sniff_extension(data: bytes) -> str | None:
    """ดูชนิดไฟล์จาก magic bytes (ไม่เชื่อชื่อไฟล์/Content-Type)"""
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:2] == b"BM":
        return ".bmp"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if data[:4] in (b"II*\x00", b"MM\x00*"):
        return ".tif"
    return None


def decode_image(data: bytes):
    """bytes -> ภาพ BGR (numpy) หรือ None ถ้าเปิดไม่ได้"""
    return cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)


def validate_image(data: bytes, filename: str) -> str:
    """คืนนามสกุลไฟล์ที่จะเก็บ หรือโยน 415 ถ้าไม่ใช่รูปภาพที่เปิดได้"""
    ext = sniff_extension(data)
    if ext is None:
        raise ApiError(415, f"รูปแบบไฟล์ไม่ถูกต้อง: {filename} ไม่ใช่ไฟล์รูปภาพ (รองรับ {SUPPORTED})")
    if decode_image(data) is None:
        raise ApiError(415, f"รูปแบบไฟล์ไม่ถูกต้อง: {filename} เปิดเป็นรูปภาพไม่ได้ (ไฟล์อาจเสียหาย)")
    return ext


def val_indices(n: int) -> set[int]:
    """เลือกดัชนีภาพที่ไปชุด val (~20% กระจายสม่ำเสมอ) — คลาสที่มีภาพเดียวใช้ภาพนั้นทั้ง train และ val"""
    if n <= 1:
        return {0} if n == 1 else set()
    n_val = max(1, round(n * 0.2))
    return {int(i * n / n_val) for i in range(n_val)}
