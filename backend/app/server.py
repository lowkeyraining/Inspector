"""จุดเริ่มต้นของ API ที่รวมส่วน Station (M3/M4) เข้ากับแอปเดิม — ไม่ต้องแก้ main.py

    uvicorn app.server:app --reload

เส้นทางเดิม (/health, /stream) ทำงานเหมือนเดิมทุกอย่าง ส่วน /stations, /cameras, /algorithms
เป็นของส่วน Station (ผ่าน vite proxy จะเป็น /api/stations ฯลฯ)
"""

from fastapi.middleware.cors import CORSMiddleware

from .main import app
from .station.api import create_station_app

# เผื่อกรณีหน้าเว็บชี้ VITE_API_URL ตรงมาที่ backend (ปกติใช้ proxy ของ vite จึงไม่ต้องใช้ CORS)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# mount ส่วน Station ไว้ที่ /api เพื่อไม่ให้ทับเส้นทางเดิมของกล้อง (/health, /stream)
app.mount("/api", create_station_app())
