"""Panel Spotify helpers (tablet-panel v4.9.4).

Service panel_spotify.play_in_album {track: "spotify:track:<id>"}:
plays the track inside its album (Spotify "offset"), so Next continues with the album instead of
stopping after one song. HA's own media_player.play_media can't pass an offset.

Spotify's Web API cannot start a song radio (no radio/station URI, Recommendations restricted since
2024-11-27), so this is the closest a remote control can get. Uses the Spotify integration's own
client (its OAuth session); no credentials here. Falls back to playing the track alone.
"""

from __future__ import annotations

import json
import logging
import re

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

_LOGGER = logging.getLogger(__name__)
DOMAIN = "panel_spotify"
TRACK_RE = re.compile(r"^spotify:track:([A-Za-z0-9]{22})$")

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
SCHEMA = vol.Schema({vol.Required("track"): vol.All(cv.string, vol.Match(TRACK_RE))})


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    async def play_in_album(call: ServiceCall) -> None:
        track = call.data["track"]
        entries = [e for e in hass.config_entries.async_entries("spotify") if getattr(e, "runtime_data", None)]
        if not entries:
            raise HomeAssistantError("Spotify is not set up")
        data = entries[0].runtime_data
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
        await data.coordinator.async_request_refresh()

    hass.services.async_register(DOMAIN, "play_in_album", play_in_album, schema=SCHEMA)
    return True
