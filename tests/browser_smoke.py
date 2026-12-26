"""Exercise the offline creator with a temporary generated track and no real notes."""
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "ssplayer-coach-notes" / "scripts" / "coach.mjs"

def coach(*args, data=None):
    env = dict(os.environ)
    env.setdefault("SSCOACH_PYTHON", sys.executable)
    return json.loads(subprocess.check_output(["node", str(CLI), *map(str, args)], env=env, input=data))

def run(temp):
    source = temp / "BC1"
    source.mkdir()
    subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-f", "lavfi", "-i",
                    "sine=frequency=220:duration=20", str(source / "01-Demo.mp3")], check=True)
    page = temp / "notes.html"
    summary = coach("make", source, "--out", page)
    assert summary["canExport"] and summary["waveCount"] == 1
    password = secrets.token_hex(12)
    archive = temp / "demo.ssnote"
    errors, urls = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.environ.get("COACH_BROWSER") or None, headless=True,
                                     args=["--mute-audio", "--disable-background-networking"])
        try:
            p = browser.new_page(offline=True, accept_downloads=True, viewport=dict(width=1280,height=900))
            p.set_default_timeout(12000)
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.on("request", lambda r: urls.append(r.url.split(":")[0]))
            p.goto(page.as_uri())
            assert p.inner_text("#total") == "0"
            p.click("#global")
            p.fill("#text", "嗯，那个，咱们先向左走 4 拍，再来，再来")
            p.click("#polish")
            p.select_option("#toneChoice", "cue")
            assert p.input_value("#polished") == "先向左走 4 拍，再来，再来！"
            p.click("#takePolished")
            p.click("#save")
            p.click("#batchBtn")
            p.fill("#raw", "T1 00:00：呃，不要跳\nT1 00:08：记得收回\nT1 99:00：时间不对")
            p.click("#parse")
            assert p.input_value("#r0") == "不要跳"
            p.uncheck('.review input[data-i="1"]')
            p.click("#apply")
            p.click("#pendingBtn")
            assert p.input_value("#raw") == "T1 00:08：记得收回\nT1 99:00：时间不对"
            p.fill("#raw", "")
            p.click("#close")
            p.click("#exportBtn")
            p.fill("#password", password)
            p.fill("#again", password)
            with p.expect_download() as downloaded:
                p.click("#confirmExport")
            downloaded.value.save_as(archive)
            actual = coach("check", page, archive, data=password.encode())
            assert actual["matched"] == [["T1", 2, 1]]
            p.close()
            p = browser.new_page(offline=True, viewport=dict(width=390,height=844))
            p.on("pageerror", lambda e: errors.append(str(e)))
            p.on("request", lambda r: urls.append(r.url.split(":")[0]))
            p.goto(page.as_uri())
            p.click("#importBtn")
            p.set_input_files("#noteFile", archive)
            p.fill("#password", password)
            p.click("#confirmLoad")
            p.wait_for_selector("#overview .note")
            notes = p.inner_text("#overview")
            assert "先向左走 4 拍，再来，再来！" in notes and "不要跳" in notes
            assert "嗯" not in notes and "00:00" in notes and "本节全局" in notes
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors and set(urls) <= {"file","blob","data"}
        finally:
            browser.close()

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        run(Path(tmp))
    print("Local browser creation, editing, export and re-open passed.")
