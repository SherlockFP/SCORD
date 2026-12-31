"""Hesap ve oturum uçları."""
import asyncio
import hashlib
import os
import re
import secrets

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from . import db, hub, legacy, views
from .core import COOKIE, SESSION_MS, Me, fail, hash_token, limit, new_id, open_session, text

api = APIRouter(prefix="/api/auth")


def _scrypt(password: str, salt: bytes) -> str:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1).hex()


async def hash_password(password: str) -> str:
    salt = os.urandom(16)
    return f"{salt.hex()}:{await asyncio.to_thread(_scrypt, password, salt)}"


async def check_password(password: str, stored: str) -> bool:
    salt, digest = stored.split(":")
    return secrets.compare_digest(await asyncio.to_thread(_scrypt, password, bytes.fromhex(salt)), digest)


_DUMMY = f"{'00' * 16}:{'00' * 64}"  # olmayan kullanıcıda da aynı süre harcanır


class Credentials(BaseModel):
    username: str
    password: str
    name: str = ""


def _login(request: Request, response: Response, uid: int):
    token = open_session(uid, request.headers.get("user-agent", ""))
    https = request.headers.get("x-forwarded-proto", request.url.scheme) == "https"
    response.set_cookie(COOKIE, token, max_age=SESSION_MS // 1000, httponly=True, samesite="lax", secure=https)
    return views.me(db.one("SELECT * FROM users WHERE id=?", uid))


def _ip(request: Request) -> str:
    return request.client.host if request.client else "?"


@api.post("/register")
async def register(body: Credentials, request: Request, response: Response):
    limit(f"reg:{_ip(request)}", 20, 3600)
    username = body.username.strip().lower()
    if not re.fullmatch(r"[a-z0-9_.]{3,24}", username):
        fail(422, "Kullanıcı adı 3–24 karakter olmalı; harf (a-z), rakam, nokta ve alt çizgi kullanabilirsin.")
    if not 8 <= len(body.password) <= 200:
        fail(422, "Parola en az 8 karakter olmalı.")
    name = text(body.name or body.username, 32, "Görünen ad")
    password = await hash_password(body.password)
    if db.one("SELECT 1 FROM users WHERE username=?", username):
        fail(409, "Bu kullanıcı adı alınmış.")
    uid = new_id()
    accents = ["#f5a524", "#ff7a59", "#e5679a", "#9b8cff", "#4ea8f5", "#2fbfa7", "#7fb83d"]
    db.insert("users", id=uid, username=username, name=name, **{"pass": password}, accent=accents[(uid >> 10) % len(accents)])
    legacy.claim(uid, body.name or body.username, body.password)
    return _login(request, response, uid)


@api.post("/login")
async def login(body: Credentials, request: Request, response: Response):
    username = body.username.strip().lower()
    limit(f"login:{_ip(request)}:{username}", 8, 300)
    limit(f"login:{_ip(request)}", 60, 300)
    u = db.one("SELECT * FROM users WHERE username=?", username)
    if not await check_password(body.password, u["pass"] if u else _DUMMY) or not u:
        fail(401, "Kullanıcı adı veya parola yanlış.")
    return _login(request, response, u["id"])


@api.get("/me")
async def whoami(me: Me):
    return views.me(me)


@api.post("/logout")
async def logout(request: Request, response: Response):
    db.run("DELETE FROM sessions WHERE token=?", hash_token(request.cookies.get(COOKIE, "")))
    response.delete_cookie(COOKIE)
    return {"ok": True}


class PasswordChange(BaseModel):
    current: str
    new: str


@api.post("/password")
async def change_password(body: PasswordChange, me: Me, request: Request, response: Response):
    limit(f"pw:{me['id']}", 6, 300)
    if not await check_password(body.current, me["pass"]):
        fail(403, "Şu anki parolan yanlış.")
    if not 8 <= len(body.new) <= 200:
        fail(422, "Parola en az 8 karakter olmalı.")
    db.update("users", me["id"], **{"pass": await hash_password(body.new)})
    await _drop_sessions(me["id"])
    _login(request, response, me["id"])
    return {"ok": True}


@api.get("/sessions")
async def sessions(me: Me, request: Request):
    current = hash_token(request.cookies.get(COOKIE, ""))
    return [{"agent": s["agent"], "created_at": s["created_at"], "current": s["token"] == current}
            for s in db.rows("SELECT * FROM sessions WHERE user_id=? ORDER BY created_at DESC", me["id"])]


@api.post("/logout-all")
async def logout_all(me: Me, request: Request, response: Response):
    """Diğer cihazlardaki oturumları kapatır, bu cihazınkini yeniler."""
    await _drop_sessions(me["id"])
    _login(request, response, me["id"])
    return {"ok": True}


async def _drop_sessions(uid: int):
    db.run("DELETE FROM sessions WHERE user_id=?", uid)
    for c in list(hub.conns.get(uid, ())):  # açık sekme yeni çerezle kendiliğinden tekrar bağlanır
        await c.close(4001)
