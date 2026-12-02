# /// script
# requires-python = ">=3.11"
# dependencies = ["websockets>=13"]
# ///
"""Send one or more Home Assistant WebSocket commands and print the JSON results.

usage: uv run tools/ha_ws.py '{"type":"marketplace/info"}' ['{"type":...}' ...]
Reads the token from ../.ha_token. HA_WS env overrides the ws URL (default: the tablet's current IP via tools/panel-ip).
"""
import asyncio
import json
import os
import pathlib
import subprocess
import sys

import websockets

URL = os.environ.get("HA_WS") or "ws://%s:8123/api/websocket" % subprocess.run(
    [pathlib.Path(__file__).parent / "panel-ip"], capture_output=True, text=True, check=True
).stdout.strip()
TOKEN = (pathlib.Path(__file__).parent.parent / ".ha_token").read_text().strip()


async def main(cmds):
    async with websockets.connect(URL, max_size=64 * 1024 * 1024) as ws:
        await ws.recv()
        await ws.send(json.dumps({"type": "auth", "access_token": TOKEN}))
        auth = json.loads(await ws.recv())
        if auth.get("type") != "auth_ok":
            sys.exit(f"auth failed: {auth}")
        for i, raw in enumerate(cmds, start=1):
            msg = json.loads(raw)
            msg["id"] = i
            await ws.send(json.dumps(msg))
            while True:
                r = json.loads(await ws.recv())
                if r.get("id") == i and r.get("type") == "result":
                    print(json.dumps(r.get("result") if r.get("success") else {"error": r.get("error")}, indent=1))
                    break


asyncio.run(main(sys.argv[1:]))
