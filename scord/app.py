import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.gzip import GZipMiddleware

from . import (auth, automod, community, daily, db, dms, gallery, games, legacy, media, messages, p2p, party, progress, role_panels, saved, scheduled, servers, social, storage, voice, ws)
from .core import same_origin

logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
ROOT = Path(__file__).parent.parent


@asynccontextmanager
async def lifespan(_):
    db.connect()
    legacy.import_rooms()
    party.recover()
    tasks = [asyncio.create_task(job()) for job in (community.ticker, scheduled.ticker, storage.sweeper)]
    yield
    for task in tasks:
        task.cancel()


app = FastAPI(title="SCORD", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


class BodyLimit:
    """JSON gövdeleri belleğe bütün olarak okunur; sınırsız gövde sunucuyu düşürür. Yüklemeler kendi sınırını diske yazarken uygular."""

    def __init__(self, app, limit=1 << 20):
        self.app, self.limit = app, limit

    async def __call__(self, scope, receive, send):
        size = 0

        async def counted():
            nonlocal size
            m = await receive()
            size += len(m.get("body", b""))
            if size > self.limit:
                raise HTTPException(413, "Gönderilen bilgi çok büyük.")
            return m
        await self.app(scope, receive if scope["type"] != "http" or scope["path"] == "/api/uploads" else counted, send)


app.add_middleware(BodyLimit)
app.add_middleware(GZipMiddleware, minimum_size=1000)

CSP = ("default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' data: blob: https://*.giphy.com https://i.ytimg.com; media-src 'self' blob:; connect-src 'self'; frame-src https://www.youtube.com "
       "https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method not in ("GET", "HEAD") and not same_origin(request.headers):
        return JSONResponse({"detail": "Kaynak uyuşmuyor."}, 403)
    r = await call_next(request)
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    r.headers.setdefault("Content-Security-Policy", CSP)
    if request.url.path.startswith("/static/fonts/"):
        r.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    elif not request.url.path.startswith("/uploads/"):
        r.headers["Cache-Control"] = "no-cache"  # ETag ile doğrulanır, sürüm numarası gerekmez
    return r


@app.exception_handler(RequestValidationError)
async def invalid(_, exc):
    return JSONResponse({"detail": "Gönderilen bilgi eksik ya da hatalı."}, 422)


@app.exception_handler(OverflowError)
async def too_large(_, exc):  # SQLite'ın 64 bitine sığmayan kimlik
    return JSONResponse({"detail": "Bulunamadı."}, 404)


@app.exception_handler(UnicodeEncodeError)
async def not_text(_, exc):  # tek kalmış UTF-16 yarısı (\ud800) ne kaydedilebilir ne gönderilebilir
    return JSONResponse({"detail": "Metinde geçersiz bir karakter var."}, 422)


for module in (auth, servers, messages, dms, social, community, automod, progress, role_panels, games, party, daily, media, voice, ws, saved, scheduled, gallery, storage):
    app.include_router(module.api)

app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")


@app.api_route("/healthz", methods=["GET", "HEAD"])
async def health():
    return {"ok": True}


@app.get("/i/{code}")
async def invite_link(code: str):
    return RedirectResponse(f"/#/davet/{quote(code)}")


@app.get("/u/{username}")
async def friend_link(username: str):
    return RedirectResponse(f"/#/ekle/{quote(username)}")


@app.api_route("/", methods=["GET", "HEAD"])
async def index():
    return FileResponse(ROOT / "static" / "index.html")
