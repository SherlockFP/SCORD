"""WebSocket ucu. Diğer modüller olaylarını @on("ad") ile kaydeder."""
import asyncio
import json
import logging
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from . import db, hub, views
from .core import COOKIE, limit, session_user

api = APIRouter()
log = logging.getLogger("scord")
handlers = {}
closers = []  # bağlantı kapanınca çağrılır: fn(conn)


def on(name):
    def deco(fn):
        handlers[name] = fn
        return fn
    return deco


def announce(uid: int):
    """Kullanıcının kartını (ad, avatar, durum, etkinlik) tanıyanlara yayınlar."""
    hub.push(hub.acquaintances(uid), "user_update", views.user(uid))


@on("ping")
def ping(c, d):
    c.send("pong", d)


@on("idle")
def idle(c, d):
    c.idle = bool(d)
    announce(c.uid)


@api.websocket("/ws")
async def socket(ws: WebSocket):
    origin = ws.headers.get("origin")
    u = session_user(ws.cookies.get(COOKIE))
    if (origin and urlsplit(origin).netloc != ws.headers.get("host")) or not u:
        await ws.accept()
        return await ws.close(4001)
    await ws.accept()
    c = hub.Conn(u["id"], ws)
    first = u["id"] not in hub.conns
    hub.conns.setdefault(u["id"], set()).add(c)
    c.send("ready", views.bootstrap(u))
    if first:
        announce(u["id"])
    writer = asyncio.create_task(c.writer())
    try:
        while True:
            msg = json.loads(await ws.receive_text())
            fn = handlers.get(msg.get("t"))
            if not fn:
                continue
            try:
                if msg["t"] not in ("rtc", "ping"):
                    limit(f"ws:{c.uid}", 120, 10)
                r = fn(c, msg.get("d"))
                if asyncio.iscoroutine(r):
                    await r
            except HTTPException as e:
                c.send("error", {"message": e.detail, "for": msg["t"]})
            except (KeyError, TypeError, ValueError, AttributeError):
                c.send("error", {"message": "Geçersiz istek.", "for": msg["t"]})
    except (WebSocketDisconnect, RuntimeError, ValueError, AttributeError):
        pass
    finally:
        writer.cancel()
        for fn in closers:
            fn(c)
        hub.conns[c.uid].discard(c)
        if not hub.conns[c.uid]:
            del hub.conns[c.uid]
            hub.push(hub.acquaintances(c.uid), "user_update", views.user(c.uid))
