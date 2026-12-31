from fastapi import APIRouter

api = APIRouter(prefix="/api")


async def ticker():
    pass


@api.get("/config")
async def config():
    return {"ice": [], "turn": False, "gifs": False, "max_upload": 26214400}
