"""นำเข้ารูปจาก Google Drive (UC4: ช่องทางอัปโหลดแบบ Google Drive)

รองรับลิงก์ที่แชร์แบบ "ทุกคนที่มีลิงก์":
  - ลิงก์ไฟล์เดี่ยว: ดาวน์โหลดได้เลย
  - ลิงก์โฟลเดอร์: ต้องตั้ง GOOGLE_API_KEY (Google Drive API) เพื่อลิสต์ไฟล์ในโฟลเดอร์
"""

import json
import re
import urllib.error
import urllib.parse
import urllib.request

from .errors import ApiError

_FILE_RE = re.compile(r"/file/d/([A-Za-z0-9_-]+)")
_FOLDER_RE = re.compile(r"/folders/([A-Za-z0-9_-]+)")
_ID_RE = re.compile(r"[?&]id=([A-Za-z0-9_-]+)")


def parse_drive_url(url: str) -> tuple[str, str]:
    """-> ("file"|"folder", id)"""
    if "drive.google.com" not in url and "docs.google.com" not in url:
        raise ApiError(422, "ลิงก์ไม่ถูกต้อง: ต้องเป็นลิงก์จาก Google Drive")
    m = _FOLDER_RE.search(url)
    if m:
        return "folder", m.group(1)
    m = _FILE_RE.search(url) or _ID_RE.search(url)
    if m:
        return "file", m.group(1)
    raise ApiError(422, "ลิงก์ไม่ถูกต้อง: ไม่พบรหัสไฟล์หรือโฟลเดอร์ของ Google Drive")


def http_get(url: str, max_bytes: int) -> bytes:
    """ดึงข้อมูลจาก URL (ฟังก์ชันนี้ถูกสลับเป็นของจำลองได้ในเทส)"""
    req = urllib.request.Request(url, headers={"User-Agent": "Inspector/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            data = res.read(max_bytes + 1)
    except urllib.error.HTTPError as e:
        raise ApiError(502, f"ดึงข้อมูลจาก Google Drive ไม่สำเร็จ (HTTP {e.code}) — ตรวจสอบว่าแชร์แบบสาธารณะ") from e
    except (urllib.error.URLError, TimeoutError) as e:
        raise ApiError(502, "เชื่อมต่อ Google Drive ไม่ได้ — ตรวจสอบอินเทอร์เน็ต") from e
    if len(data) > max_bytes:
        raise ApiError(413, "ไฟล์ใหญ่เกินกำหนด")
    return data


def list_folder_images(folder_id: str, api_key: str, fetch, max_files: int) -> list[dict]:
    if not api_key:
        raise ApiError(400, "นำเข้าทั้งโฟลเดอร์ต้องตั้งค่า GOOGLE_API_KEY ที่ backend (หรือใช้ลิงก์ไฟล์เดี่ยว)")
    files: list[dict] = []
    token = ""
    while len(files) < max_files:
        query = {
            "q": f"'{folder_id}' in parents and trashed = false",
            "fields": "nextPageToken,files(id,name,mimeType)",
            "pageSize": "200",
            "key": api_key,
        }
        if token:
            query["pageToken"] = token
        raw = fetch("https://www.googleapis.com/drive/v3/files?" + urllib.parse.urlencode(query), 5_000_000)
        payload = json.loads(raw.decode("utf-8"))
        files += [f for f in payload.get("files", []) if str(f.get("mimeType", "")).startswith("image/")]
        token = payload.get("nextPageToken", "")
        if not token:
            break
    return files[:max_files]


def download_file(file_id: str, api_key: str, fetch, max_bytes: int) -> bytes:
    if api_key:
        url = f"https://www.googleapis.com/drive/v3/files/{file_id}?alt=media&key={api_key}"
    else:
        url = f"https://drive.google.com/uc?export=download&id={file_id}"
    return fetch(url, max_bytes)


def file_name(file_id: str, api_key: str, fetch) -> str:
    """ชื่อไฟล์ (ใช้ได้เมื่อมี API key) ไม่งั้นใช้รหัสไฟล์"""
    if not api_key:
        return f"drive-{file_id}"
    try:
        raw = fetch(f"https://www.googleapis.com/drive/v3/files/{file_id}?fields=name&key={api_key}", 1_000_000)
        return json.loads(raw.decode("utf-8")).get("name") or f"drive-{file_id}"
    except (ApiError, ValueError):
        return f"drive-{file_id}"
