from __future__ import annotations

import asyncio
import json
import os
from contextlib import asynccontextmanager
from email.utils import parsedate_to_datetime

import httpx
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from x_router import API_KEY, _compute_verified_flag, _normalize_verified_type, router as x_router

POLL_INTERVAL = float(os.getenv("TRACK_POLL_INTERVAL", "30"))
TRACKED: set[str] = {u.strip().lstrip("@") for u in os.getenv("TRACKED_USERS", "elonmusk").split(",") if u.strip()}
SEEN: dict[str, set[str]] = {}
BACKLOG: dict[str, list[dict]] = {}
BACKLOG_LIMIT = 20
CLIENTS: set[WebSocket] = set()


def _iso(created_at: str | None) -> str:
    try:
        return parsedate_to_datetime(created_at).isoformat()
    except Exception:
        return created_at or ""


def _tweet_payload(username: str, t: dict) -> dict:
    media: list[dict] = []
    for m in (t.get("extendedEntities") or {}).get("media") or []:
        if m.get("type") == "photo":
            media.append({"type": "photo", "url": m.get("media_url_https") or m.get("media_url")})
        elif m.get("type") in ("video", "animated_gif"):
            mp4s = sorted(
                [v for v in (m.get("video_info") or {}).get("variants") or [] if v.get("content_type") == "video/mp4"],
                key=lambda v: v.get("bitrate", 0),
                reverse=True,
            )
            media.append({"type": m.get("type"), "url": mp4s[0]["url"] if mp4s else m.get("url")})
    a = t.get("author")
    return {
        "type": "retweet" if t.get("retweeted_tweet") else "reply" if t.get("isReply") else "quote" if t.get("quoted_tweet") else "tweet",
        "username": username,
        "tweet": {
            "id": t.get("id"),
            "text": t.get("text"),
            "created_at": _iso(t.get("createdAt")),
            "url": t.get("url") or t.get("twitterUrl"),
            "metrics": {
                "reply_count": t.get("replyCount") or 0,
                "retweet_count": t.get("retweetCount") or 0,
                "like_count": t.get("likeCount") or 0,
            },
            "media": media,
        },
        "author": {
            "name": a.get("name"),
            "username": a.get("userName"),
            "avatar": a.get("profilePicture"),
            "verified": _compute_verified_flag(a),
            "verified_type": _normalize_verified_type(a),
        }
        if a
        else None,
        "timestamp": _iso(t.get("createdAt")),
    }


async def _broadcast(payload: dict) -> None:
    text = json.dumps(payload)
    for ws in list(CLIENTS):
        try:
            await ws.send_text(text)
        except Exception:
            CLIENTS.discard(ws)


async def _poll_loop() -> None:
    async with httpx.AsyncClient(timeout=20.0) as client:
        while True:
            for username in list(TRACKED):
                try:
                    r = await client.get(
                        "https://api.twitterapi.io/twitter/user/last_tweets",
                        params={"userName": username},
                        headers={"X-API-Key": API_KEY},
                    )
                    tweets = (r.json().get("data") or {}).get("tweets") or []
                    seen = SEEN.get(username)
                    first = seen is None
                    if first:
                        seen = SEEN[username] = set()
                    for t in sorted(tweets, key=lambda t: str(t.get("id"))):
                        tid = str(t.get("id"))
                        if tid in seen:
                            continue
                        seen.add(tid)
                        payload = _tweet_payload(username, t)
                        BACKLOG.setdefault(username, []).append(payload)
                        BACKLOG[username] = BACKLOG[username][-BACKLOG_LIMIT:]
                        if not first:
                            await _broadcast(payload)
                except Exception as e:
                    print(f"poll {username}: {e!r}")
            await asyncio.sleep(POLL_INTERVAL)


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(_poll_loop())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.include_router(x_router)


@app.get("/track")
async def track_list():
    return {"tracked": sorted(TRACKED)}


@app.post("/track")
async def track_add(req: Request):
    TRACKED.update(u.strip().lstrip("@") for u in ((await req.json()).get("usernames") or []) if u.strip())
    return {"tracked": sorted(TRACKED)}


@app.delete("/track")
async def track_remove(req: Request):
    for u in [u.strip().lstrip("@") for u in ((await req.json()).get("usernames") or [])]:
        TRACKED.discard(u)
        SEEN.pop(u, None)
        BACKLOG.pop(u, None)
    return {"tracked": sorted(TRACKED)}


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    CLIENTS.add(ws)
    try:
        for payload in sorted((p for lst in BACKLOG.values() for p in lst), key=lambda p: p["tweet"]["created_at"]):
            await ws.send_text(json.dumps(payload))
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        CLIENTS.discard(ws)
