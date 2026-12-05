"""Panel Spotify helpers (android-home-panel v4.23).

Services (all use the Spotify integration's own client and OAuth session; no credentials here):
- play_in_album {track}: plays the track inside its album (Spotify "offset"), so Next continues with the album
  instead of stopping after one song. HA's own media_player.play_media can't pass an offset. Spotify's Web API
  cannot start a song radio, so this is the closest a remote control can get (v4.9.4).
- queue -> {queue: [...]}: the real Up Next (GET /me/player/queue, up to 20 items) (v4.11).
- add_to_queue {uri}: POST /me/player/queue (tracks and episodes only; Spotify can't remove or reorder) (v4.11).
- play_from_queue {uri, index}: jump to an Up Next item (v4.23). The Web API has no "play queue item", so: a song that
  belongs to the playing playlist/album (and isn't one queued by hand ahead of it) restarts that context at the song's
  position; anything else is reached by pausing, skipping index+1 times, then resuming (a skipped song never plays long
  enough to count as played).
- library_status {uri} -> {saved, can_save}: is it in Liked Songs; can_save = the token has user-library-modify (v4.11).
- set_saved {uri, saved}: save to / remove from the library (PUT/DELETE /me/library, Feb 2026 API) (v4.11).
- refresh: refreshes the Spotify state now (coordinator.async_refresh, NOT the debounced async_request_refresh that
  update_entity uses: that one runs the first call at once and holds later ones for a 10 s cooldown, so a refresh asked
  1 s after a song change waited ~10 s and the new title/art showed late) (v4.18.1).
- request_library_access: starts the Spotify integration's re-authentication so the owner can grant
  user-library-modify (HA's Spotify integration does not ask for it).

The Spotify integration's config flow is patched to also request user-library-modify. Its own scope list is left
alone on purpose: the integration refuses to load when the token lacks any scope in that list, so adding it there
would break playback until the re-link.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

_LOGGER = logging.getLogger(__name__)
DOMAIN = "panel_spotify"
EXTRA_SCOPE = "user-library-modify"
TRACK_RE = re.compile(r"^spotify:track:([A-Za-z0-9]{22})$")
URI_RE = re.compile(r"^spotify:(track|episode|album|playlist|show):[A-Za-z0-9]{22}$")
QUEUE_RE = re.compile(r"^spotify:(track|episode):[A-Za-z0-9]{22}$")

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
SCHEMA = vol.Schema({vol.Required("track"): vol.All(cv.string, vol.Match(TRACK_RE))})
URI_SCHEMA = vol.Schema({vol.Required("uri"): vol.All(cv.string, vol.Match(URI_RE))})
QUEUE_SCHEMA = vol.Schema({vol.Required("uri"): vol.All(cv.string, vol.Match(QUEUE_RE))})
JUMP_SCHEMA = vol.Schema({vol.Required("uri"): vol.All(cv.string, vol.Match(QUEUE_RE)), vol.Required("index"): vol.All(vol.Coerce(int), vol.Range(min=0, max=49))})
SAVE_SCHEMA = vol.Schema({vol.Required("uri"): vol.All(cv.string, vol.Match(URI_RE)), vol.Required("saved"): cv.boolean})


def _patch_scopes() -> None:
    """Ask for user-library-modify on the next (re)authorisation."""
    try:
        from homeassistant.components.spotify import config_flow as cf  # noqa: PLC0415

        handler = cf.SpotifyFlowHandler
        if getattr(handler, "_panel_patched", False):
            return
        orig = handler.extra_authorize_data

        def extra(self):  # noqa: ANN001, ANN202
            data = dict(orig.fget(self))
            scopes = [s for s in data.get("scope", "").split(",") if s]
            if EXTRA_SCOPE not in scopes:
                scopes.append(EXTRA_SCOPE)
            data["scope"] = ",".join(scopes)
            return data

        handler.extra_authorize_data = property(extra)
        handler._panel_patched = True  # noqa: SLF001
    except Exception as err:  # noqa: BLE001
        _LOGGER.warning("panel_spotify: could not extend the Spotify scopes: %s", err)


def _thumb(images: list[dict]) -> str:
    """The smallest cover at least 96 px wide (sheet rows are 48 CSS px at 1.5x), else the largest."""
    imgs = sorted((i for i in images or [] if i.get("url")), key=lambda i: i.get("width") or 0)
    for i in imgs:
        if (i.get("width") or 0) >= 96:
            return i["url"]
    return imgs[-1]["url"] if imgs else ""


async def _context_uris(client, ctx: str) -> list[str]:  # noqa: ANN001
    """The track URIs of a playlist (up to 1000) or album, in order; [] for any other context or on failure."""
    m = re.match(r"^spotify:(playlist|album):([A-Za-z0-9]{22})$", ctx or "")
    if not m:
        return []
    kind, ident = m.groups()
    path = f"v1/playlists/{ident}/items" if kind == "playlist" else f"v1/albums/{ident}/tracks"
    uris: list[str] = []
    try:
        for page in range(20):
            body = json.loads(await client._get(path, params={"limit": 50, "offset": page * 50}) or "{}")  # noqa: SLF001
            items = body.get("items") or []
            for it in items:  # playlist rows hold the song under "item" (Feb 2026 API) or "track"; album rows are the song
                t = (it.get("item") or it.get("track") or {}) if kind == "playlist" else it
                uris.append((t or {}).get("uri") or "")
            if len(items) < 50 or not body.get("next"):
                break
    except Exception as err:  # noqa: BLE001
        _LOGGER.warning("panel_spotify: reading %s failed: %s", ctx, err)
        return []
    return uris


def _context_start(queue: list[str], tracks: list[str], cur: str | None) -> tuple[int, int] | None:
    """Where the context's own songs begin in Up Next (songs queued by hand come first): (queue index k, context
    position of queue[k]); None when Up Next doesn't follow the context (shuffle, or the song isn't in it)."""
    starts = [p + 1 for p, u in enumerate(tracks) if u == cur]
    for k in range(len(queue)):
        for s in starts:
            n = min(len(queue) - k, len(tracks) - s)
            if n > 0 and queue[k : k + n] == tracks[s : s + n]:
                return k, s
    return None


def _item(t: dict | None) -> dict | None:
    if not t or not t.get("uri"):
        return None
    artist = ", ".join(a.get("name", "") for a in t.get("artists") or []) or (t.get("show") or {}).get("name", "")
    images = (t.get("album") or {}).get("images") or t.get("images") or []
    return {"id": t["uri"], "title": t.get("name", ""), "artist": artist, "thumb": _thumb(images), "type": t.get("type", "track")}


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    _patch_scopes()

    def _entry():
        entries = [e for e in hass.config_entries.async_entries("spotify") if getattr(e, "runtime_data", None)]
        if not entries:
            raise HomeAssistantError("Spotify is not set up")
        return entries[0]

    def _can_save(entry) -> bool:  # noqa: ANN001
        try:
            return EXTRA_SCOPE in entry.runtime_data.session.token.get("scope", "").split(" ")
        except Exception:  # noqa: BLE001
            return False

    async def play_in_album(call: ServiceCall) -> None:
        track = call.data["track"]
        data = _entry().runtime_data
        client = data.coordinator.client

        kwargs: dict = {}
        if not (data.coordinator.data and data.coordinator.data.current_playback) and data.devices.data:
            kwargs["device_id"] = data.devices.data[0].device_id

        album = None
        try:
            raw = await client._get(f"v1/tracks/{TRACK_RE.match(track).group(1)}")  # noqa: SLF001
            album = json.loads(raw).get("album", {}).get("uri")
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("panel_spotify: album lookup for %s failed: %s", track, err)

        try:
            if album:
                await client.start_playback(context_uri=album, uri_offset=track, **kwargs)
            else:
                await client.start_playback(uris=[track], **kwargs)
        except Exception as err:
            if not album:
                raise HomeAssistantError(f"Spotify couldn't play {track}: {err}") from err
            _LOGGER.warning("panel_spotify: album play failed (%s), playing the track alone", err)
            await client.start_playback(uris=[track], **kwargs)
        # v4.18.1: like HA's own player commands: wait for Spotify to switch, then refresh directly (the debounced
        # request_refresh fired before the switch and pushed the panel's follow-up refreshes ~10 s out)
        await asyncio.sleep(0.6)
        await data.coordinator.async_refresh()

    async def queue(call: ServiceCall) -> ServiceResponse:
        client = _entry().runtime_data.coordinator.client
        try:
            raw = await client._get("v1/me/player/queue")  # noqa: SLF001
            body = json.loads(raw) if raw else {}
        except Exception as err:
            raise HomeAssistantError(f"Spotify couldn't read the queue: {err}") from err
        cur = _item(body.get("currently_playing"))
        items = [i for i in (_item(t) for t in body.get("queue") or []) if i]
        return {"current": cur["id"] if cur else None, "queue": items}

    async def add_to_queue(call: ServiceCall) -> None:
        data = _entry().runtime_data
        try:
            await data.coordinator.client.add_to_queue(call.data["uri"])
        except Exception as err:
            raise HomeAssistantError(f"Spotify couldn't add to the queue: {err}") from err

    async def play_from_queue(call: ServiceCall) -> None:
        data = _entry().runtime_data
        client = data.coordinator.client
        uri, index = call.data["uri"], call.data["index"]
        try:
            body = json.loads(await client._get("v1/me/player/queue") or "{}")  # noqa: SLF001
            pb = json.loads(await client._get("v1/me/player") or "{}")  # noqa: SLF001
        except Exception as err:
            raise HomeAssistantError(f"Spotify couldn't read the queue: {err}") from err
        queue = [(t or {}).get("uri") or "" for t in body.get("queue") or []]
        cur = (body.get("currently_playing") or {}).get("uri")
        if index >= len(queue) or queue[index] != uri:
            if uri not in queue:
                raise HomeAssistantError("not_in_queue")
            index = queue.index(uri)
        ctx = (pb.get("context") or {}).get("uri")
        playing = bool(pb.get("is_playing"))

        # 1. a song of the playing playlist/album: restart the context there
        tracks = await _context_uris(client, ctx)
        if tracks and uri in tracks:
            pos = None
            if not pb.get("shuffle_state"):
                start = _context_start(queue, tracks, cur)
                if start and index >= start[0]:
                    pos = start[1] + index - start[0]
                elif start is None:
                    pos = tracks.index(uri)
            else:
                pos = tracks.index(uri)  # with shuffle Spotify starts there and shuffles the rest
            if pos is not None:
                try:
                    _LOGGER.debug("panel_spotify: jump to %s via %s position %s", uri, ctx, pos)
                    await client._put("v1/me/player/play", {"context_uri": ctx, "offset": {"position": pos}, "position_ms": 0})  # noqa: SLF001
                    await asyncio.sleep(0.6)
                    await data.coordinator.async_refresh()
                    return
                except Exception as err:  # noqa: BLE001
                    _LOGGER.warning("panel_spotify: context jump failed (%s), skipping instead", err)

        # 2. skip to it, paused so the songs in between stay silent
        _LOGGER.debug("panel_spotify: jump to %s by skipping %s (context %s, %s tracks read)", uri, index + 1, ctx, len(tracks))
        try:
            if playing:
                await client.pause_playback()
            for _ in range(index + 1):
                await client.next_track()
                await asyncio.sleep(0.25)
            for _ in range(2):  # a next can get lost: check where we landed and finish the skips
                await asyncio.sleep(0.5)
                now = json.loads(await client._get("v1/me/player/queue") or "{}")  # noqa: SLF001
                if ((now.get("currently_playing") or {}).get("uri")) == uri:
                    break
                rest = [(t or {}).get("uri") for t in now.get("queue") or []]
                if uri not in rest:
                    break
                for _ in range(rest.index(uri) + 1):
                    await client.next_track()
                    await asyncio.sleep(0.25)
        except Exception as err:
            raise HomeAssistantError(f"Spotify couldn't skip ahead: {err}") from err
        finally:
            if playing:
                try:
                    await client._put("v1/me/player/play")  # noqa: SLF001
                except Exception as err:  # noqa: BLE001
                    _LOGGER.debug("panel_spotify: resume after skipping: %s", err)
            await data.coordinator.async_refresh()

    async def library_status(call: ServiceCall) -> ServiceResponse:
        entry = _entry()
        try:
            saved = await entry.runtime_data.coordinator.client.is_added_to_library(call.data["uri"])
        except Exception as err:
            raise HomeAssistantError(f"Spotify couldn't check the library: {err}") from err
        return {"saved": bool(saved), "can_save": _can_save(entry)}

    async def set_saved(call: ServiceCall) -> None:
        entry = _entry()
        if not _can_save(entry):
            raise HomeAssistantError("needs_library_access")
        client = entry.runtime_data.coordinator.client
        try:
            if call.data["saved"]:
                await client.save_item_to_library(call.data["uri"])
            else:
                await client.remove_item_from_library(call.data["uri"])
        except Exception as err:
            raise HomeAssistantError(f"Spotify couldn't change the library: {err}") from err

    async def refresh(call: ServiceCall) -> None:
        await _entry().runtime_data.coordinator.async_refresh()

    async def request_library_access(call: ServiceCall) -> None:
        entry = _entry()
        if _can_save(entry):
            return
        entry.async_start_reauth(hass)

    hass.services.async_register(DOMAIN, "play_in_album", play_in_album, schema=SCHEMA)
    hass.services.async_register(DOMAIN, "queue", queue, supports_response=SupportsResponse.ONLY)
    hass.services.async_register(DOMAIN, "add_to_queue", add_to_queue, schema=QUEUE_SCHEMA)
    hass.services.async_register(DOMAIN, "play_from_queue", play_from_queue, schema=JUMP_SCHEMA)
    hass.services.async_register(DOMAIN, "library_status", library_status, schema=URI_SCHEMA, supports_response=SupportsResponse.ONLY)
    hass.services.async_register(DOMAIN, "set_saved", set_saved, schema=SAVE_SCHEMA)
    hass.services.async_register(DOMAIN, "request_library_access", request_library_access)
    hass.services.async_register(DOMAIN, "refresh", refresh)
    return True
