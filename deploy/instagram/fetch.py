"""The bureaux des étudiants' latest Instagram posts, for Tafac's card.

A service of its own beside Tafac's server (docs/BDE.md): every few hours, it
reads in Tafac's database (tafac.db, read only) the Instagram accounts set in
the BDE panel, fetches each one's latest posts with Instaloader, logged in as
an account of its own, and leaves them where the server reads them:

    <DATA_DIR>/instagram/<username>/posts.json   { fetchedAt, posts }
    <DATA_DIR>/instagram/<username>/<code>.jpg   each post's image, shrunk
    <DATA_DIR>/instagram/status.json             the last round: { ok, at, error? }

Between two rounds it looks every minute, without asking Instagram anything,
for accounts to fetch at once: those the panel has just set (the server
leaves an empty file in <DATA_DIR>/instagram/wanted/, instagram.rs), and
any without posts yet. One that fails waits an hour before it's tried again
that way; the rounds still try it.

Instagram refuses anonymous visits from a server's address: the session is
an account's, made on a computer Instagram trusts (instaloader
--load-cookies safari) and copied here. An account is asked for by its
number (Profile.from_id): its profile page, asked for logged in, gives it
once.

Tafac's data folder is only read (in Docker it is mounted read only, and
the posts' folder is a volume of its own, deploy/docker-compose.yml): of
tafac.db, the accounts' names, nothing else. While the database can't be
read (Tafac's server hasn't made it yet, or is starting again: a database
no one holds open can't be opened from a folder that can't be written),
nothing is fetched and it is looked for again a minute later.

Settings (environment):
    INSTAGRAM_ACCOUNT      the account logged in (its session's username)
    INSTAGRAM_SESSION      its session file (default /session/session-<account>)
    DATA_DIR               Tafac's data folder (default /data)
    INSTAGRAM_EVERY_HOURS  between two rounds (default 3)

    python fetch.py           for ever: a round every INSTAGRAM_EVERY_HOURS, the
                              new accounts within a minute
    python fetch.py --once    one round, then stop (to try it)
"""

import io
import itertools
import json
import os
import random
import re
import sqlite3
import sys
import time
from pathlib import Path

import instaloader
from PIL import Image

ACCOUNT = os.environ.get("INSTAGRAM_ACCOUNT", "").strip()
SESSION = os.environ.get("INSTAGRAM_SESSION") or f"/session/session-{ACCOUNT}"
DATA = Path(os.environ.get("DATA_DIR", "/data"))
EVERY = float(os.environ.get("INSTAGRAM_EVERY_HOURS", "3")) * 3600
OUT = DATA / "instagram"
IDS = OUT / "ids.json"
WANTED = OUT / "wanted"
TICK = 60  # seconds between two looks for new accounts
RETRY_AFTER = 3600  # a new account that failed, before it's tried at once again

KEPT = 6  # as many as the server gives (instagram.rs SHOWN)
LOOKED_AT = 9  # pinned posts come first: the newest are among these
SIDE = 640  # the images' longest side, in pixels
# Instagram's rule for a username (the server's too, lib.rs).
USERNAME = re.compile(r"^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{1,30}$")


def say(*words):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *words, flush=True)


def write_json(path, value):
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False))
    os.replace(temporary, path)


def read_json(path, default):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return default


def accounts():
    """The usernames the BDE panel holds; None while the database can't be
    read (not made yet, or Tafac's server is starting again)."""
    try:
        database = sqlite3.connect(f"file:{DATA / 'tafac.db'}?mode=ro", uri=True, timeout=10)
        try:
            rows = database.execute(
                "SELECT DISTINCT instagram FROM associations WHERE instagram IS NOT NULL AND instagram != ''"
            ).fetchall()
        finally:
            database.close()
    except sqlite3.Error as error:
        say("tafac.db can't be read yet:", error)
        return None
    return sorted({row[0] for row in rows if USERNAME.match(row[0] or "")})


def user_id(loader, username, ids):
    """The account's number: from what was looked up before, else from its
    profile page, asked for logged in (refused to a server anonymously;
    Instagram's search is gone). Checked by asking the account by number."""
    if username in ids:
        return ids[username]
    # Instaloader asks for pages anonymously only (get_page_data): its own
    # request, with the session.
    page = loader.context._get_page(loader.context._session, f"{username}/")
    for number in dict.fromkeys(re.findall(r'"profile_id":"(\d+)"', page)):
        if instaloader.Profile.from_id(loader.context, int(number)).username.lower() == username:
            ids[username] = int(number)
            write_json(IDS, ids)
            return int(number)
    return None


def shrunk(data):
    image = Image.open(io.BytesIO(data))
    image = image.convert("RGB")
    image.thumbnail((SIDE, SIDE))
    out = io.BytesIO()
    image.save(out, "JPEG", quality=82, optimize=True, progressive=True)
    return out.getvalue()


def fetch(loader, username, number):
    folder = OUT / username
    folder.mkdir(parents=True, exist_ok=True)
    profile = instaloader.Profile.from_id(loader.context, number)
    if profile.username.lower() != username:
        say(username, ": its number is now", profile.username, "'s, looked up again next round")
        ids = read_json(IDS, {})
        ids.pop(username, None)
        write_json(IDS, ids)
        return 0
    seen = list(itertools.islice(profile.get_posts(), LOOKED_AT))
    seen.sort(key=lambda post: post.date_utc, reverse=True)
    posts = []
    for post in seen[:KEPT]:
        image = folder / f"{post.shortcode}.jpg"
        if not image.exists():
            response = loader.context.get_raw(post.url)
            temporary = image.with_name(image.name + ".tmp")
            temporary.write_bytes(shrunk(response.content))
            os.replace(temporary, image)
        posts.append({
            "shortcode": post.shortcode,
            "takenAt": int(post.date_utc.timestamp() * 1000),
            "caption": (post.caption or "")[:500],
            "video": bool(post.is_video),
        })
    write_json(folder / "posts.json", {"fetchedAt": int(time.time() * 1000), "posts": posts})
    # The images of posts no longer among the latest.
    for old in folder.glob("*.jpg"):
        if old.stem not in {post["shortcode"] for post in posts}:
            old.unlink(missing_ok=True)
    return len(posts)


def run(usernames):
    """Fetches `usernames`, logged in: { ok, error? }, and the ones that failed."""
    OUT.mkdir(parents=True, exist_ok=True)
    loader = instaloader.Instaloader(quiet=True, max_connection_attempts=1, request_timeout=30)
    try:
        loader.load_session_from_file(ACCOUNT, SESSION)
    except FileNotFoundError:
        return {"ok": False, "error": "no_session"}, []
    if loader.test_login() is None:
        return {"ok": False, "error": "logged_out"}, []

    ids = read_json(IDS, {})
    failed = []
    for index, username in enumerate(usernames):
        if index:
            time.sleep(random.uniform(20, 60))  # not all at once
        try:
            number = user_id(loader, username, ids)
            if number is None:
                say(username, ": no such account")
                failed.append(username)
                continue
            say(username, ":", fetch(loader, username, number), "posts")
        except instaloader.exceptions.LoginRequiredException:
            return {"ok": False, "error": "logged_out"}, failed
        except Exception as error:  # one account's trouble isn't the others'
            say(username, ": failed,", type(error).__name__, error)
            failed.append(username)

    # Instagram renews the session's cookies: kept for the next time.
    try:
        loader.save_session_to_file(SESSION)
    except OSError as error:
        say("session not saved:", error)
    return ({"ok": True, "failed": failed} if failed else {"ok": True}), failed


def wanted(failed_at):
    """The accounts to fetch at once: asked for by the panel (wanted/), or
    without posts yet; not one that failed less than RETRY_AFTER ago."""
    asked = {path.name for path in WANTED.glob("*")} if WANTED.is_dir() else set()
    known = accounts()
    if known is None:
        return []
    names = [name for name in known if name in asked or not (OUT / name / "posts.json").exists()]
    now = time.time()
    return [name for name in names if now - failed_at.get(name, 0) >= RETRY_AFTER]


def done_asking(names):
    for name in names:
        (WANTED / name).unlink(missing_ok=True)
    # Asked for an account the panel no longer holds: nothing to fetch.
    known = accounts() if WANTED.is_dir() else None
    if known is not None:
        for path in WANTED.glob("*"):
            if path.name not in known:
                path.unlink(missing_ok=True)


def attempt(usernames, failed_at):
    try:
        status, failed = run(usernames)
    except Exception as error:
        status, failed = {"ok": False, "error": type(error).__name__}, list(usernames)
        say("failed:", error)
    if not status["ok"]:
        say("stopped:", status["error"], "(docs/BDE.md: renew the session)")
        # The session's trouble, not theirs: none asked again in a minute.
        failed = list(usernames)
    now = time.time()
    for name in failed:
        failed_at[name] = now
    for name in set(usernames) - set(failed):
        failed_at.pop(name, None)
    write_json(OUT / "status.json", dict(status, at=int(now * 1000)))
    return status


def main():
    if not ACCOUNT:
        sys.exit("INSTAGRAM_ACCOUNT is not set")
    OUT.mkdir(parents=True, exist_ok=True)
    failed_at = {}
    next_round = 0
    while True:
        if time.time() >= next_round:
            names = accounts()
            if names is None:
                # No database to read: the round waits for it, a minute at
                # a time.
                if "--once" in sys.argv:
                    sys.exit("tafac.db can't be read")
                time.sleep(TICK)
                continue
            attempt(names, failed_at)
            done_asking(names)
            if "--once" in sys.argv:
                return
            next_round = time.time() + EVERY * random.uniform(0.9, 1.1)
        else:
            names = wanted(failed_at)
            if names:
                say("new:", ", ".join(names))
                attempt(names, failed_at)
                done_asking(names)
        time.sleep(TICK)


if __name__ == "__main__":
    main()
