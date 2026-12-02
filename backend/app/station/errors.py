"""ข้อผิดพลาดที่ตอบกลับเป็น JSON {"detail": "ข้อความภาษาไทย"} พร้อมสถานะ HTTP"""


class ApiError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail
