"""Publish a minimal, explicitly opted-in subset of Discord events."""
import json
import os
import re
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

OUTPUT = Path("assets/data/discord-events.json")


def public_events(raw, guild_id, prefix="[PUBLIC]", sync_all=False):
    if not isinstance(raw, list):
        raise ValueError("Expected a list of Discord scheduled events")
    result = []
    for event in raw:
        if event.get("status") not in (1, 2):
            continue
        title = event.get("name", "").strip()
        if not sync_all:
            if not title.casefold().startswith(prefix.casefold()):
                continue
            title = title[len(prefix):].strip()
        event_id = str(event.get("id", ""))
        start = event.get("scheduled_start_time")
        end = event.get("scheduled_end_time")
        if not title or not re.fullmatch(r"[0-9]+", event_id) or not start:
            continue
        # Ensure valid, time-zone aware timestamps before writing.
        start_dt = datetime.fromisoformat(start.replace("Z", "+00:00"))
        if start_dt.tzinfo is None:
            raise ValueError("Discord returned a timestamp without a time zone")
        if end:
            end_dt = datetime.fromisoformat(end.replace("Z", "+00:00"))
            if end_dt.tzinfo is None or end_dt <= start_dt:
                raise ValueError("Discord returned an invalid end timestamp")
        result.append({
            "id": "discord-" + event_id,
            "title": title,
            "starts_at": start,
            "ends_at": end,
            "link": f"https://discord.com/events/{guild_id}/{event_id}",
        })
    return sorted(result, key=lambda e: (datetime.fromisoformat(e["starts_at"].replace("Z", "+00:00")), e["id"]))


def main():
    token = os.environ.get("DISCORD_BOT_TOKEN", "").strip()
    guild = os.environ.get("DISCORD_GUILD_ID", "").strip()
    prefix = os.environ.get("DISCORD_EVENT_PREFIX", "").strip() or "[PUBLIC]"
    sync_all = os.environ.get("DISCORD_SYNC_ALL", "").lower() == "true"
    if not token or not re.fullmatch(r"[0-9]+", guild):
        raise SystemExit("Set DISCORD_BOT_TOKEN and DISCORD_GUILD_ID.")
    request = Request(
        f"https://discord.com/api/v10/guilds/{guild}/scheduled-events?with_user_count=false",
        headers={"Authorization": f"Bot {token}", "User-Agent": "SOBDocsEventSync/1.0"},
    )
    try:
        with urlopen(request, timeout=30) as response:
            raw = json.load(response)
    except HTTPError as error:
        raise SystemExit(f"Discord returned HTTP {error.code}; previous feed retained.") from None
    except URLError:
        raise SystemExit("Discord connection failed; previous feed retained.") from None
    events = public_events(raw, guild, prefix, sync_all)
    serialized = json.dumps({"events": events}, ensure_ascii=False, indent=2) + "\n"
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    # Replace only after a successful fetch and transformation.
    temporary = OUTPUT.with_suffix(".tmp")
    temporary.write_text(serialized, encoding="utf-8")
    temporary.replace(OUTPUT)
    print(f"Published {len(events)} public scheduled event(s).")


if __name__ == "__main__":
    main()
