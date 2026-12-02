"""REST API ของส่วน Station (Starlette) — ชั้นบางที่แปลง HTTP <-> StationService / TrainingManager

เขียนด้วย Starlette ตรง ๆ แล้วให้แอป FastAPI เดิม mount เข้าไป (ดู app/server.py) จึงไม่ต้องแก้ main.py
และไม่ต้องใช้ python-multipart: รูปภาพส่งเป็น raw body (fetch(url, {method:"POST", body: file}))

ข้อผิดพลาดตอบเป็น {"detail": "ข้อความภาษาไทย"} — 404 ไม่พบ, 409 ขัดแย้งกับสถานะ (เช่น ลบ Station ที่เปิดใช้งานอยู่),
413 ไฟล์ใหญ่, 415 ไม่ใช่รูปภาพ, 422 ข้อมูลไม่ถูกต้อง
"""

import json
from typing import Any, Callable
from urllib.parse import unquote

from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Route

from .algorithms import ALGORITHMS
from .db import Database
from .errors import ApiError
from .inference import Predictor
from .service import DEFAULT_ACTOR, StationService
from .settings import Settings
from .training import TrainingManager, default_worker_command


class Ctx:
    """ข้อมูลของคำขอที่ส่งให้ฟังก์ชันจัดการ (ทำงานใน thread pool ได้ เพราะเป็นงาน DB/ไฟล์แบบ blocking)"""

    __slots__ = ("params", "query", "actor", "body", "raw")

    def __init__(self, params: dict, query: dict, actor: str, body: Any, raw: bytes | None):
        self.params = params
        self.query = query
        self.actor = actor
        self.body = body
        self.raw = raw


def _actor(request: Request) -> str:
    # header ต้องเป็น ASCII — หน้าเว็บส่งชื่อแบบ encodeURIComponent
    value = unquote(request.headers.get("x-actor", "")).strip()
    return value[:60] or DEFAULT_ACTOR


async def _read_json(request: Request) -> dict:
    try:
        data = await request.json()
    except ValueError:
        raise ApiError(400, "ข้อมูลที่ส่งมาไม่ใช่ JSON ที่ถูกต้อง") from None
    if not isinstance(data, dict):
        raise ApiError(400, "ข้อมูลที่ส่งมาต้องเป็น JSON แบบ object")
    return data


def create_station_app(
    settings: Settings | None = None,
    *,
    predictor: Any = None,
    worker_command: Callable | None = None,
    drive_fetch: Callable | None = None,
) -> Starlette:
    settings = settings or Settings.from_env()
    db = Database(settings.db_path)
    service = StationService(db, settings, **({"drive_fetch": drive_fetch} if drive_fetch else {}))
    service.predictor = predictor or Predictor(settings.imgsz)
    manager = TrainingManager(service, settings, worker_command or default_worker_command)

    def route(path: str, method: str, fn: Callable[[Ctx], Any], *, json_body=False, raw_body=False) -> Route:
        async def handler(request: Request) -> Response:
            body = await _read_json(request) if json_body else None
            raw = None
            if raw_body:
                length = request.headers.get("content-length")
                if length and length.isdigit() and int(length) > settings.max_upload_bytes:
                    raise ApiError(413, f"ไฟล์ใหญ่เกินกำหนด ({settings.max_upload_bytes // (1024 * 1024)} MB)")
                raw = await request.body()
            ctx = Ctx(dict(request.path_params), dict(request.query_params), _actor(request), body, raw)
            result = await run_in_threadpool(fn, ctx)
            if isinstance(result, Response):
                return result
            if isinstance(result, tuple):
                data, status = result
                return JSONResponse(data, status_code=status)
            return JSONResponse(result)

        return Route(path, handler, methods=[method])

    def positive_query_int(ctx: Ctx, key: str, default: int) -> int:
        raw = ctx.query.get(key)
        return int(raw) if raw is not None and raw.isdigit() else default

    S = "/stations/{sid:int}"

    def delete_station(c: Ctx):
        service.delete_station(c.params["sid"])
        return {"ok": True}

    def delete_class(c: Ctx):
        service.delete_class(c.params["sid"], c.params["cid"])
        return {"ok": True}

    def delete_image(c: Ctx):
        service.delete_image(c.params["sid"], c.params["iid"])
        return {"ok": True}

    def upload_image(c: Ctx):
        name = unquote(c.query.get("filename", "")) or "image"
        return service.add_image(c.params["sid"], c.params["cid"], name, c.raw or b""), 201

    def predict(c: Ctx):
        image_id = c.query.get("imageId")
        return service.predict(
            c.params["sid"],
            c.params["vid"],
            c.raw if c.raw else None,
            int(image_id) if image_id and image_id.isdigit() else None,
        )

    def get_image(c: Ctx):
        path = service.image_file(c.params["sid"], c.params["iid"])
        return FileResponse(path, headers={"Cache-Control": "private, max-age=3600"})

    routes = [
        route("/cameras", "GET", lambda c: service.cameras()),
        route("/algorithms", "GET", lambda c: ALGORITHMS),
        route("/stations", "GET", lambda c: service.list_stations()),
        route("/stations", "POST", lambda c: (service.create_station(c.body, c.actor), 201), json_body=True),
        route(S, "GET", lambda c: service.get_station(c.params["sid"])),
        route(S, "PATCH", lambda c: service.update_station(c.params["sid"], c.body, c.actor), json_body=True),
        route(S, "DELETE", delete_station),
        route(
            S + "/active",
            "POST",
            lambda c: service.set_active(c.params["sid"], bool((c.body or {}).get("isActive")), c.actor),
            json_body=True,
        ),
        route(S + "/activity", "GET", lambda c: service.activity(c.params["sid"], positive_query_int(c, "limit", 200))),
        route(S + "/classes", "GET", lambda c: service.classes(c.params["sid"])),
        route(S + "/classes", "POST", lambda c: (service.add_class(c.params["sid"], c.body.get("name")), 201), json_body=True),
        route(S + "/classes/{cid:int}", "PATCH", lambda c: service.rename_class(c.params["sid"], c.params["cid"], c.body.get("name")), json_body=True),
        route(S + "/classes/{cid:int}", "DELETE", delete_class),
        route(S + "/classes/{cid:int}/images", "POST", upload_image, raw_body=True),
        route(S + "/classes/{cid:int}/import-drive", "POST", lambda c: service.import_drive(c.params["sid"], c.params["cid"], c.body.get("url")), json_body=True),
        route(S + "/images/{iid:int}", "GET", get_image),
        route(S + "/images/{iid:int}", "DELETE", delete_image),
        route(S + "/training", "GET", lambda c: manager.latest(c.params["sid"])),
        route(S + "/training", "POST", lambda c: (manager.start(c.params["sid"], c.body, c.actor), 201), json_body=True),
        route(S + "/training/cancel", "POST", lambda c: manager.cancel(c.params["sid"])),
        route(S + "/models/{vid:int}/activate", "POST", lambda c: service.activate_model(c.params["sid"], c.params["vid"], c.actor)),
        route(S + "/models/{vid:int}/predict", "POST", predict, raw_body=True),
    ]

    def on_api_error(request: Request, exc: Exception) -> Response:
        assert isinstance(exc, ApiError)
        return JSONResponse({"detail": exc.detail}, status_code=exc.status)

    def on_server_error(request: Request, exc: Exception) -> Response:
        return JSONResponse({"detail": "เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์"}, status_code=500)

    app = Starlette(routes=routes, exception_handlers={ApiError: on_api_error, Exception: on_server_error})
    app.state.settings = settings
    app.state.service = service
    app.state.manager = manager
    return app
