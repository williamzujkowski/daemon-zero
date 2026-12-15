"""Drive the release APK through native views on one disposable, explicitly named emulator."""

import argparse
import base64
from dataclasses import asdict, dataclass
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import time
import xml.etree.ElementTree as ET

import uiautomator2

from android_system_anr import dialog_windows, dismissible_anr


PACKAGE = "com.daemonzero.app"
ACTIVITY = f"{PACKAGE}/.MainActivity"
BOUNDS = re.compile(r"\[(\d+),(\d+)]\[(\d+),(\d+)]")
EXECUTE = ("manual-cycle", "[ EXECUTE_CLOCK_CYCLE ] Execute clock cycle")
FINAL_NODE = "p5_transcendence_singularity"
FINAL_DRIVER = f"node-{FINAL_NODE}-unlock"
# A system ANR dialog raised while the emulator settles stays up until answered (#737). The journey answers Wait
# for a non-app process only, a few times at most; the app's own ANR is never answered and still fails the job.
ANR_WAIT_ID = "android:id/aerr_wait"
MAX_SYSTEM_ANRS = 3


@dataclass(frozen=True)
class Progress:
    schema: int
    phase: int
    iteration: int
    cycles: int | float
    nodes: tuple[str, ...]


class Journey:
    def __init__(self, serial: str, evidence: Path):
        self.serial = serial
        self.evidence = evidence
        self.device = None
        self.last_xml = ""
        self.system_anrs: list[dict] = []
        self.refused_anr = False
        self.settled: dict | None = None
        self.connect()

    def connect(self) -> None:
        self.adb("get-state")
        self.device = uiautomator2.connect(self.serial)
        config = self.device.jsonrpc.getConfigurator()
        config["waitForIdleTimeout"] = 0
        applied = self.device.jsonrpc.setConfigurator(config)
        if applied["waitForIdleTimeout"] != 0:
            raise RuntimeError("UI Automator still waits for idle on the live terminal")

    def adb(self, *args: str, allow_absent: bool = False, limit: int = 45) -> bytes:
        result = subprocess.run(
            ["adb", "-s", self.serial, *args], capture_output=True, timeout=limit, check=False
        )
        if result.returncode != 0 and not (
            allow_absent and result.returncode == 1 and not result.stdout and not result.stderr
        ):
            error = (result.stderr or result.stdout).decode(errors="replace").strip()
            raise RuntimeError(f"adb {args[0]} exited {result.returncode}: {error}")
        return result.stdout

    def capture(self, name: str) -> None:
        if self.last_xml:
            (self.evidence / f"{name}.xml").write_text(self.last_xml, encoding="utf-8")
        png = self.adb("exec-out", "screencap", "-p")
        if not png.startswith(b"\x89PNG\r\n\x1a\n"):
            raise RuntimeError("adb screencap did not return a PNG")
        (self.evidence / f"{name}.png").write_bytes(png)

    def wait(self, description: str, predicate, timeout: float = 35):
        deadline = time.monotonic() + timeout
        last_error = None
        while time.monotonic() < deadline:
            try:
                self.last_xml = self.device.dump_hierarchy(max_depth=80)
                nodes = [node for node in ET.fromstring(self.last_xml).iter("node") if node.get("package") == PACKAGE]
                match = predicate(nodes)
                if match is not None:
                    return match
                if ANR_WAIT_ID in self.last_xml:
                    self.dismiss_system_anr()
            except (ET.ParseError, uiautomator2.exceptions.UiAutomationNotConnectedError) as error:
                last_error = error
            time.sleep(0.25)
        detail = f"; hierarchy error: {last_error}" if last_error else ""
        raise RuntimeError(f"Timed out waiting for {description}{detail}")

    def dismiss_system_anr(self) -> bool:
        """Answer Wait on the visible ANR dialog when every ANR window names a non-app process (#737)."""
        button = next((node for node in ET.fromstring(self.last_xml).iter("node")
            if node.get("resource-id") == ANR_WAIT_ID and node.get("package") == "android"), None)
        bounds = BOUNDS.fullmatch(button.get("bounds", "")) if button is not None else None
        if bounds is None:
            return False
        windows = self.adb("shell", "dumpsys", "window", "windows", limit=15).decode(errors="replace")
        processes = dismissible_anr(windows, PACKAGE)
        if processes is None:
            if not self.refused_anr:
                self.refused_anr = True
                anr, errors = dialog_windows(windows)
                print(f"ANR dialog left in place (app or unidentified): anr={anr} errors={errors}", flush=True)
            return False
        if len(self.system_anrs) >= MAX_SYSTEM_ANRS:
            raise RuntimeError(f"System ANR dialog kept returning after {MAX_SYSTEM_ANRS} Wait answers: {processes}")
        name = f"system-anr-{len(self.system_anrs) + 1}"
        self.system_anrs.append({"processes": processes, "evidence": name})
        self.capture(name)
        # The real window list behind the decision; the spec fixtures are synthetic until one is kept (#737).
        (self.evidence / f"{name}-windows.log").write_text(windows[-65536:], encoding="utf-8")
        left, top, right, bottom = map(int, bounds.groups())
        self.adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))
        print(f"Answered Wait on a system ANR dialog for {processes} ({name})", flush=True)
        return True

    def settle(self, timeout: float = 60, quiet: int = 3) -> dict:
        """Before the first launch, wait for boot to finish and for no ANR window over a few polls."""
        started = time.monotonic()
        clean = 0
        while time.monotonic() - started < timeout:
            booted = self.adb("shell", "getprop", "sys.boot_completed", limit=10).strip() == b"1"
            animation = self.adb("shell", "getprop", "init.svc.bootanim", limit=10).strip()
            windows = self.adb("shell", "dumpsys", "window", "windows", limit=15).decode(errors="replace")
            anr, errors = dialog_windows(windows)
            if anr or errors:
                clean = 0
                if dismissible_anr(windows, PACKAGE) is None:
                    # Not ours to answer; the journey meets it and fails exactly as it did before #737.
                    print(f"Error dialog up before launch left in place: anr={anr} errors={errors}", flush=True)
                    return {"settled": False, "seconds": round(time.monotonic() - started, 2), "blocked": anr + errors}
                # The window can be listed a moment before its buttons are drawn; the next poll retries.
                self.last_xml = self.device.dump_hierarchy(max_depth=40)
                self.dismiss_system_anr()
            elif booted and animation in (b"stopped", b""):
                clean += 1
                if clean >= quiet:
                    return {"settled": True, "seconds": round(time.monotonic() - started, 2)}
            else:
                clean = 0
            time.sleep(1)
        # Readiness was already confirmed by the lane; the journey's own assertions still decide the result.
        print(f"System did not settle within {timeout:.0f} s; launching anyway", flush=True)
        return {"settled": False, "seconds": round(time.monotonic() - started, 2)}

    @staticmethod
    def matches(node, test_id: str, label: str) -> bool:
        resource = node.get("resource-id", "").rsplit("/", 1)[-1]
        description = node.get("content-desc", "")
        return resource == test_id or label in (node.get("text"), description) or description.startswith(f"{label}.")

    def tap(self, test_id: str, label: str) -> None:
        def target(nodes):
            for node in nodes:
                if self.matches(node, test_id, label) and node.get("enabled") == "true":
                    bounds = BOUNDS.fullmatch(node.get("bounds", ""))
                    if bounds:
                        left, top, right, bottom = map(int, bounds.groups())
                        if left < right and top < bottom:
                            return (left + right) // 2, (top + bottom) // 2
            return None

        x, y = self.wait(test_id, target)
        self.adb("shell", "input", "tap", str(x), str(y))

    def text(self, needle: str):
        return self.wait(
            repr(needle),
            lambda nodes: next((node for node in nodes if any(
                needle in node.get(attribute, "") for attribute in ("text", "content-desc")
            )), None),
        )

    def open_menu(self) -> None:
        self.tap("menu-open", "[ MENU ] Game menu")
        self.text("GAME MENU")

    def export_progress(self, name: str) -> Progress:
        self.open_menu()
        self.tap("save-open", "Saves: code transfer")
        self.tap("save-export", "Export save code")

        def field(nodes):
            for node in nodes:
                if self.matches(node, "save-code", "Save code"):
                    value = node.get("text", "")
                    if node.get("class") == "android.widget.EditText" and value:
                        return value
            return None

        code = self.wait("exported save code from the native text field", field)
        try:
            state = json.loads(base64.b64decode("".join(code.split()), validate=True))
            progress = Progress(
                schema=state["schemaVersion"], phase=state["currentPhase"],
                iteration=state["iteration"], cycles=state["cycles"],
                nodes=tuple(state["unlockedNodes"]),
            )
        except (ValueError, TypeError, KeyError) as error:
            raise RuntimeError("Native save field did not contain a complete export") from error
        self.capture(name)
        self.tap("menu-close", "Close game menu")
        return progress

    def start_app(self, name: str) -> None:
        if self.adb("shell", "pidof", PACKAGE, allow_absent=True).strip():
            raise RuntimeError("Expected no running release process before cold launch")
        output = self.adb("shell", "am", "start", "-W", "-n", ACTIVITY).decode().strip()
        (self.evidence / f"{name}-launch.txt").write_text(output + "\n", encoding="utf-8")
        if not re.search(r"(?m)^Status: ok$", output):
            raise RuntimeError(f"Android failed to start {ACTIVITY}: {output}")

    def diagnose_boot(self) -> None:
        nodes = []
        if self.last_xml:
            for node in ET.fromstring(self.last_xml).iter("node"):
                nodes.append({"id": node.get("resource-id"), "class": node.get("class"),
                              "package": node.get("package"), "bounds": node.get("bounds")})
        print(f"Native boot hierarchy: {json.dumps(nodes[:35], separators=(',', ':'))}", flush=True)
        pids = self.adb("shell", "pidof", PACKAGE, allow_absent=True, limit=4).decode().split()
        if pids and re.fullmatch(r"[0-9]+", pids[0]):
            errors = self.adb("shell", "logcat", "-d", "--pid=" + pids[0], "-s", "ReactNativeJS:E", "AndroidRuntime:E", limit=7)
            print(f"Native startup JavaScript/Android errors: {errors[-6000:].decode(errors='replace')}", flush=True)

    def launch(self, name: str) -> None:
        self.start_app(name)
        try:
            self.text("BOOT SEQUENCE")
            self.wait("native EXECUTE control", lambda nodes: next(
                (node for node in nodes if self.matches(node, *EXECUTE) and node.get("enabled") == "true"), None
            ))
        except Exception:
            try:
                self.diagnose_boot()
            except Exception as diagnostic_error:
                print(f"Native boot diagnostics did not complete: {diagnostic_error}", flush=True)
            raise
        self.capture(name)

    def exact_text(self, expected: str) -> None:
        self.wait(repr(expected), lambda nodes: next((node for node in nodes
            if expected in (node.get("text"), node.get("content-desc"))), None))

    @staticmethod
    def menu_view_bounds(info):
        bounds = info.get("visibleBounds", info["bounds"])
        return [bounds[key] for key in ("left", "top", "right", "bottom")]

    def menu_frame(self, test_id: str, empty_input: bool):
        if empty_input:
            # Pause is inspected with the menu root active and no Save field mounted.
            # Read target and scroll bounds from one frame rather than racing two
            # independent UiObject exists/info requests after a scroll.
            self.last_xml = self.device.dump_hierarchy(max_depth=40)
            relevant = {node.get("resource-id", "").rsplit("/", 1)[-1]: node
                        for node in ET.fromstring(self.last_xml).iter("node") if node.get("package") == PACKAGE}
            view = relevant.get("menu-scroll")
            item = relevant.get(test_id)
            return (self.bounds(view) if view is not None else None,
                    self.bounds(item) if item is not None and item.get("enabled") == "true" else None)
        view = self.device(resourceIdMatches=r"(^|.*/)menu-scroll$")
        item = self.device(resourceIdMatches=rf"(^|.*/){re.escape(test_id)}$")
        for _ in range(5):
            try:
                frame = self.menu_view_bounds(view.info) if view.exists else None
                info = item.info if item.exists else None
                target = self.menu_view_bounds(info) if info is not None and info["enabled"] else None
                if frame is not None or target is not None:
                    return frame, target
            except uiautomator2.exceptions.UiObjectNotFoundError:
                pass
            time.sleep(0.3)
        return None, None

    def menu_tap(self, test_id: str, label: str, press: bool = True, trace: bool = False) -> None:
        frames = []
        for attempt in range(12):
            frame, target = self.menu_frame(test_id, empty_input=trace)
            if target is not None:
                left, top, right, bottom = target
                if left < right and top < bottom:
                    if press:
                        self.adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))
                    return
            if frame is None:
                if trace:
                    self.log_menu_geometry("after menu viewport failed to settle")
                raise RuntimeError(f"Native menu scroll viewport did not settle before {test_id}")
            left, top, right, bottom = frame
            frames.append([left, top, right, bottom])
            if bottom - top < 24:
                break
            # Save only scrolls at ordinary size. Keep that gesture outside its
            # EditText and inside the panel; the menu root can use the safe centre.
            x = str((left + right) // 2 if trace else right - 28)
            start, end = bottom - 12, top + 12
            if attempt >= 8:
                start, end = end, start
            self.adb("shell", "input", "swipe", x, str(start), x, str(end), "650")
            if trace and attempt == 0:
                self.log_menu_geometry("after first centre swipe")
        raise RuntimeError(f"Cannot expose {label} in the native save menu: {frames}")

    def paste_fixture(self, code: str, capture_name: str | None = None) -> None:
        self.open_menu()
        tap_menu = self.tap if capture_name is not None else self.menu_tap
        tap_menu("save-open", "Saves: code transfer")
        tap_menu("save-code", "Save code")
        self.device.set_clipboard(code, "DAEMON emulator save fixture")
        if self.device.clipboard != code:
            raise RuntimeError("The native clipboard did not return the exact fixture")
        self.adb("shell", "input", "keycombination", "KEYCODE_CTRL_LEFT", "KEYCODE_A")
        self.adb("shell", "input", "keyevent", "KEYCODE_PASTE")
        if capture_name is None:
            # Query the field itself. Serializing a whole accessibility tree with the
            # 30 KiB multiline value disconnected the hosted automation transport.
            field = self.device(resourceIdMatches=r"(^|.*/)save-code$", className="android.widget.EditText")
            deadline = time.monotonic() + 10
            while field.get_text(timeout=2) != code:
                if time.monotonic() >= deadline:
                    raise RuntimeError("The native Save input did not read back the exact fixture")
                time.sleep(0.15)
            print("Native Save field matched the exact clipboard fixture", flush=True)
        else:
            self.wait("exact save code in the native input", lambda nodes: next((node for node in nodes
                if self.matches(node, "save-code", "Save code")
                and node.get("class") == "android.widget.EditText" and node.get("text") == code), None))
            self.capture(capture_name)
        if capture_name is None:
            # A Back sent after the IME hid can close the save modal and discard the input.
            # Tapping idle scroll padding is safe with or without the keyboard.
            viewport = self.device(resourceIdMatches=r"(^|.*/)menu-scroll$")
            _, top, right, _ = self.menu_view_bounds(viewport.info)
            self.adb("shell", "input", "tap", str(right - 8), str(top + 8))
        else:
            # Preserve the existing ending journey's handling of a real soft keyboard.
            ime = self.adb("shell", "dumpsys", "input_method").decode(errors="replace")
            if re.search(r"\bmInputShown=true\b", ime):
                self.adb("shell", "input", "keyevent", "KEYCODE_BACK")
        tap_menu("save-import", "Import save code")
        if capture_name is not None:
            self.exact_text("REPLACE RUN")
        elif not self.device(resourceIdMatches=r"(^|.*/)save-import-confirm$").wait(timeout=10):
            raise RuntimeError("The exact native Save code did not reach the Replace Run confirmation")
        tap_menu("save-import-confirm", "Confirm Replace run from save code")

    def import_fixture(self, code: str) -> Progress:
        self.paste_fixture(code, "08-exact-save-paste")
        imported = self.export_progress("09-imported-progress")
        if imported.phase != 5 or FINAL_NODE in imported.nodes:
            raise RuntimeError(f"Expected an unfinished Phase 5 checkpoint, got {imported}")
        return imported

    @staticmethod
    def bounds(node) -> tuple[int, int, int, int]:
        match = BOUNDS.fullmatch(node.get("bounds", ""))
        if match is None:
            raise RuntimeError("Native view has no screen bounds")
        return tuple(map(int, match.groups()))

    def remedy_snapshot(self):
        def sample(nodes):
            indexed = {node.get("resource-id", "").rsplit("/", 1)[-1]: node for node in nodes}
            if "terminal-primary-scroll" in indexed and ("sticky-chrome" in indexed or "warning-compact-cue" in indexed):
                return indexed
            return None
        return self.wait("native remedy scroll and pinned alerts", sample)

    def pane_tab(self, slot: str) -> None:
        tabs = self.device(resourceIdMatches=r"(^|.*/)terminal-tabs-scroll$", scrollable=True)
        item = self.device(resourceIdMatches=rf"(^|.*/)tab-{slot}$")
        step = tabs.scroll.horiz.backward if slot == "CORE" else tabs.scroll.horiz.forward
        def tabs_ready(nodes):
            ids = {node.get("resource-id", "").rsplit("/", 1)[-1] for node in nodes}
            return True if "terminal-tabs-scroll" in ids and "menu-dialog" not in ids else None

        for _ in range(6):
            self.wait("terminal tabs after the menu closes", tabs_ready, timeout=8)
            try:
                if item.exists or not step(steps=28):
                    break
            except uiautomator2.exceptions.UiObjectNotFoundError:
                # A finished modal animation can replace the native selector between queries.
                time.sleep(0.25)
        self.tap(f"tab-{slot}", f"{slot} pane")

    def reveal_in_pane(self, test_id: str, touch: bool = True, scroll: bool = True, full_height: int = 88, forward: bool = True, attempts: int = 22, prefix: bool = False, directed: bool = False):
        samples = []
        swipe_direction = 1 if forward else -1
        for attempt in range(attempts if scroll else 1):
            nodes = self.remedy_snapshot()
            left, top, right, bottom = self.bounds(nodes["terminal-primary-scroll"])
            band = self.bounds(nodes["alert-band"]) if "alert-band" in nodes else None
            sticky = self.bounds(nodes["warning-compact-cue"] if "warning-compact-cue" in nodes else nodes["sticky-chrome"])
            protected_top = max(top, sticky[3]) if sticky[1] <= top + 2 else top
            scroll_bounds = [left, top, right, bottom]
            item_id = next((key for key in nodes if key.startswith(test_id)), test_id) if prefix else test_id
            item = nodes.get(item_id)
            box = self.bounds(item) if item is not None else None
            sample = {"target_px": box, "sticky_px": sticky, "band_px": band, "scroll_px": scroll_bounds}
            if test_id == "rep-rep_p4_solar_array-buy" and attempt % 5 == 0:
                sample["visible_purchase_keys"] = [key for key in nodes if key.endswith("-buy") or key.startswith("node-")][:10]
            if directed and attempt % 4 == 0:
                sample["direction"] = "forward" if swipe_direction == 1 else "backward"
                sample["nearby_keys"] = [key for key in nodes if key.startswith(("workspace-", "rep-op_", "allocation-", "widget-"))][:10]
            samples.append(sample)
            if item is not None:
                x1, y1, x2, y2 = box
                enough_space = y2 - y1 >= full_height and x2 - x1 >= 88 and protected_top <= y1 < y2 <= bottom
                extent = self.native_extent(item_id) if enough_space else None
                if extent is not None:
                    sample["native_extent"] = extent
                if extent is not None and extent["bounds"] == extent["visibleBounds"] == list(box):
                    if touch:
                        if item.get("enabled") != "true":
                            raise RuntimeError(f"Cannot activate disabled native target {test_id}")
                        self.adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
                    return {**sample, "label": item.get("content-desc"), "text": item.get("text"), "id": item_id}
                if y1 < protected_top:
                    swipe_direction = -1
                elif y2 > bottom - 4 or (extent is not None and extent["bounds"][3] > bottom):
                    swipe_direction = 1
            if not scroll:
                break
            distance = bottom - protected_top
            if distance < 88:
                raise RuntimeError(f"Pinned chrome leaves {distance}px below it while seeking {test_id}. {json.dumps(sample)}")
            if not directed and attempt == attempts - 8 and item is None:
                swipe_direction *= -1
            x = (left + right) // 2
            mid = (bottom + protected_top) // 2
            # The 320dp 200% work feed is long. Larger overlapping swipes keep the
            # same bounded count while covering it; use fine movement near a seen target.
            long_step = box is None and (directed or test_id == "rep-rep_p4_solar_array-buy")
            delta = min(245 if long_step else 110, distance // 3)
            self.adb("shell", "input", "swipe", str(x), str(mid + delta * swipe_direction),
                     str(x), str(mid - delta * swipe_direction), "400" if directed and long_step else "550")
        raise RuntimeError(f"Cannot expose native target {test_id}: {json.dumps(samples, separators=(',', ':'))}")

    def corporate_trace(self, area: str, lever: str) -> dict:
        nodes = self.remedy_snapshot()
        ids = ("tab-CORE", "tab-CORP", "pane-scroll-CORE", "pane-scroll-CORP", "workspace-CORP-work",
               "workspace-CORP-" + area, "terminal-primary-scroll", "sticky-chrome", "warning-compact-cue", "allocation-value", lever)
        return {key: {"bounds": self.bounds(nodes[key]), "selected": nodes[key].get("selected"),
                      "enabled": nodes[key].get("enabled")} for key in ids if key in nodes}

    def visit_corporate_work(self) -> None:
        # An already-open target must never be mistaken for a successful new remedy.
        self.pane_tab("CORE")
        self.pane_tab("CORP")
        work_id = "workspace-CORP-work"
        self.reveal_in_pane(work_id, touch=False)
        work = self.remedy_snapshot().get(work_id)
        if work is None or work.get("selected") != "true":
            self.reveal_in_pane(work_id, scroll=False)

        def fresh_work(nodes):
            views = {node.get("resource-id", "").rsplit("/", 1)[-1]: node for node in nodes}
            previous_lever = "allocation-value" in views or any(key.startswith("rep-op_") and key.endswith("-dismiss") for key in views)
            if previous_lever:
                return None
            if all(views.get(key) is not None and views[key].get("selected") == "true" for key in ("tab-CORP", work_id)):
                return True
            return None

        self.wait("selected native CORP Work without the preceding lever", fresh_work, timeout=12)

    def ready_without_scrolling(self, lever: str, nodes, capped_role: str | None = None):
        views = {node.get("resource-id", "").rsplit("/", 1)[-1]: node for node in nodes}
        corp = views.get("tab-CORP")
        scroll = views.get("terminal-primary-scroll")
        sticky = views.get("warning-compact-cue", views.get("sticky-chrome"))
        if corp is None or corp.get("selected") != "true" or scroll is None or sticky is None:
            return None
        left, top, right, bottom = self.bounds(scroll)
        protected_top = max(top, self.bounds(sticky)[3])
        action = views.get(lever)
        if action is None or action.get("enabled") != "true":
            return None
        x1, y1, x2, y2 = self.bounds(action)
        if left <= x1 and x2 <= right and protected_top <= y1 and y2 <= bottom and x2 - x1 >= 88 and y2 - y1 >= 88:
            extent = self.native_extent(lever)
            if extent is None or extent["bounds"] != extent["visibleBounds"] or extent["bounds"] != [x1, y1, x2, y2]:
                return None
            arrival = {"id": action.get("resource-id"), "target_px": [x1, y1, x2, y2], "native_extent": extent,
                       "scroll_px": [left, top, right, bottom], "sticky_px": self.bounds(sticky),
                       "corp_tab_px": self.bounds(corp)}
            if capped_role is not None:
                role = next((node for node in nodes if (node.get("text") or node.get("content-desc")) == capped_role), None)
                if role is None:
                    return None
                rx1, ry1, rx2, ry2 = self.bounds(role)
                if not (left <= rx1 < rx2 <= x1 and protected_top <= ry1 < y2 and y1 < ry2 <= bottom):
                    return None
                arrival["capped_role_px"] = [rx1, ry1, rx2, ry2]
                arrival["capped_role_text"] = capped_role
            return arrival
        return None

    def check_corporate_arrival(self, area: str, slot: str, target: str, lever: str, capped_role: str | None = None) -> dict:
        before = self.corporate_trace(area, lever)
        tab_id = "tab-" + slot
        if before.get(tab_id, {}).get("selected") != "true" or lever in before:
            raise RuntimeError(f"Unexpected native starting surface for {slot}/{area}: {before}")
        result = self.reveal_in_pane(target, forward=slot == "CORE")
        if result["label"] != f"Open {area.upper()}":
            raise RuntimeError(f"Incorrect native accessibility label for {target}")
        print(f"Native remedy tap {slot}/{area}: {json.dumps(result, separators=(',', ':'))}", flush=True)
        fresh = self.corporate_trace(area, lever)
        print(f"Native post-tap {slot}/{area}: {json.dumps(fresh, separators=(',', ':'))}", flush=True)
        area_id = "workspace-CORP-" + area
        try:
            # No harness swipe is permitted between pressing the route and observing
            # its automatically exposed destination. Supplementary checks follow this gate.
            arrival = self.wait("automatically exposed native corporate destination",
                                lambda nodes: self.ready_without_scrolling(lever, nodes, capped_role), timeout=12)
            print(f"Native automatic arrival {slot}/{area}: {json.dumps(arrival, separators=(',', ':'))}", flush=True)
            # Check the area's selected semantics after proving the usable control.
            # Its tab may be above the viewport once the action is exposed.
            destination = self.reveal_in_pane(area_id, touch=False, forward=False, attempts=36, directed=True)
            fresh_area = self.remedy_snapshot()
            selected = fresh_area.get(area_id)
            corp = fresh_area.get("tab-CORP")
            if selected is None or selected.get("selected") != "true" or corp is None or corp.get("selected") != "true":
                raise RuntimeError(f"Native {area_id} did not expose its selected state in the same CORP pane")
            print(f"Native selected destination {slot}/{area}: {json.dumps(destination, separators=(',', ':'))}", flush=True)
        except Exception:
            details = self.corporate_trace(area, lever)
            details["lever_native_extent"] = self.native_extent(lever)
            if capped_role is not None:
                details["visible_capped_role"] = [self.bounds(node) for node in self.remedy_snapshot().values()
                                                  if (node.get("text") or node.get("content-desc")) == capped_role]
            print(f"Native route failure {slot}/{area}: {json.dumps(details, separators=(',', ':'))}", flush=True)
            raise
        return {"button": result, "first_fresh_hierarchy": fresh, "automatic_arrival": arrival,
                "destination": destination}

    def reveal_live_response(self, touch: bool = False, forward: bool = True) -> dict:
        ack = self.reveal_in_pane("response-acknowledge", touch=False, forward=forward)
        notice = self.remedy_snapshot().get("response-notice")
        if notice is None:
            raise RuntimeError("ACK was not inside a visible live response notice")
        if touch:
            left, top, right, bottom = ack["target_px"]
            self.adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))
        return {**ack, "notice_px": self.bounds(notice)}

    def response_transition(self) -> dict:
        item = self.reveal_in_pane("response-transition-", touch=False, full_height=1, prefix=True)
        identity = item["text"] or item["label"] or ""
        count = int(item["id"].rsplit("-", 1)[-1])
        if "→" not in identity or count < 1:
            raise RuntimeError("The explicit live response leaf had no transition or queue membership")
        rows = {"transition": identity, "count": count}
        if count > 1:
            queue = self.reveal_in_pane("response-queue-count", touch=False, full_height=1)
            if (queue["text"] or queue["label"]) != f"{count} updates waiting":
                raise RuntimeError("Expected the live queue count next to its transition")
            rows["count_text"] = queue["text"] or queue["label"]
        return rows

    def native_extent(self, test_id: str) -> dict | None:
        try:
            node = self.device(resourceIdMatches=rf"(^|.*/){re.escape(test_id)}$").info
        except uiautomator2.exceptions.UiObjectNotFoundError:
            return None
        return {key: [node[key][edge] for edge in ("left", "top", "right", "bottom")]
                for key in ("bounds", "visibleBounds")}

    def pin_warning_chrome(self, compact: bool):
        pin_id = "warning-compact-cue" if compact else "alert-band"
        for _ in range(10):
            nodes = self.remedy_snapshot()
            left, top, right, bottom = self.bounds(nodes["terminal-primary-scroll"])
            if pin_id in nodes and abs(self.bounds(nodes[pin_id])[1] - top) <= 2:
                return nodes
            x = (left + right) // 2
            height = bottom - top
            self.adb("shell", "input", "swipe", str(x), str(top + height * 3 // 4),
                     str(x), str(top + height // 4), "350")
        raise RuntimeError(f"Could not pin the existing warning chrome ({pin_id})")

    def check_warning_return(self, kind: str) -> dict:
        # Locate (but do not touch) the pending response. The pinned cue is now reachable after the warning band.
        before_transition = self.response_transition()
        before = self.reveal_live_response(forward=before_transition["count"] == 1)
        nodes = self.remedy_snapshot()
        cue = nodes.get("warning-compact-cue")
        if cue is None or cue.get("content-desc") != "Show run-ending warnings":
            raise RuntimeError("The persistent cue has no accessible button label")
        x1, y1, x2, y2 = self.bounds(cue)
        cue_bounds = self.native_extent("warning-compact-cue")
        if cue_bounds is None or cue_bounds["bounds"] != cue_bounds["visibleBounds"] or cue_bounds["bounds"] != [x1, y1, x2, y2]:
            raise RuntimeError(f"Persistent warning cue is clipped: {cue_bounds}")
        if x2 - x1 < 88 or y2 - y1 < 88 or "insolvency-warning" in nodes:
            raise RuntimeError("The persistent cue must be fully touchable from beyond the full warning text")

        # One physical press. No swipes or repeat presses until the full warning target is revealed.
        self.adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))

        def appeared(snapshot):
            indexed = {node.get("resource-id", "").rsplit("/", 1)[-1]: node for node in snapshot}
            first = indexed.get("insolvency-warning")
            pinned = indexed.get("warning-compact-cue")
            if first is None or pinned is None or self.bounds(first)[1] < self.bounds(pinned)[3]:
                return None
            if sum(node.get("resource-id", "").endswith("alert-band") for node in snapshot) != 1:
                raise RuntimeError("Expected exactly one full warning region after cue")
            return {key: self.bounds(indexed[key]) for key in
                    ("alert-band", "warning-compact-cue", "insolvency-warning", "power-warning", "brownout-warning") if key in indexed}

        arrival = self.wait("full warning text automatically exposed by one cue touch", appeared, timeout=12)
        natural_band = self.native_extent("alert-band")
        if natural_band is None:
            raise RuntimeError("Could not measure the raw warning extent after cue arrival")
        needed = {"insolvency-warning", "power-warning"} | ({"brownout-warning"} if kind == "three" else set())
        if not needed.issubset(arrival):
            # The 200% full text can be taller than the available viewport at its first edge.
            # Scroll physically to sample the remaining text in the same flow before returning to ACK.
            for warning in needed - arrival.keys():
                sample = self.reveal_in_pane(warning, touch=False, full_height=1)
                arrival[warning] = sample["target_px"]
        after_transition = self.response_transition()
        after = self.reveal_live_response(forward=after_transition["count"] == 1)
        if before_transition != after_transition:
            raise RuntimeError(f"Frozen pending response changed around one cue: {before_transition!r} -> {after_transition!r}")
        return {"cue": cue_bounds, "warning_return": arrival, "natural_band": natural_band,
                "ack_before": before, "ack_after": after, "response_transition": before_transition}

    def run_remedy_case(self, kind: str, profile: str) -> dict:
        print(f"Native warning geometry: {profile}/{kind}", flush=True)
        self.pane_tab("CORP")
        entry = self.remedy_snapshot()
        key_set = ("alert-band", "sticky-chrome", "terminal-primary-scroll", "warning-compact-cue")
        evidence = {"entry_bounds_px": {key: self.bounds(entry[key]) for key in key_set if key in entry}}
        compact = profile != "regular"
        warnings = self.pin_warning_chrome(compact)
        pin_id = "warning-compact-cue" if compact else "sticky-chrome"
        if not compact and "warning-compact-cue" in warnings:
            raise RuntimeError("Ordinary profile must retain the full pinned warning band")
        evidence["active_pin_px"] = self.bounds(warnings[pin_id])
        evidence["scroll_px"] = self.bounds(warnings["terminal-primary-scroll"])
        evidence["window_px"] = self.bounds(warnings["terminal-screen"])
        evidence["tabs_px"] = self.bounds(warnings["terminal-tabs-scroll"])
        expected_size = (640, 1136) if profile == "compact-large" else (720, 1280)
        root = evidence["window_px"]
        if (root[2] - root[0], root[3] - root[1]) != expected_size:
            raise RuntimeError(f"Native app was not measured at {expected_size}: {root}")
        evidence["top_inset_px"] = evidence["scroll_px"][1] - root[1]
        evidence["bottom_inset_px"] = root[3] - evidence["tabs_px"][3]
        evidence["remaining_px"] = evidence["scroll_px"][3] - evidence["active_pin_px"][3]
        print(f"Native pinned geometry {profile}/{kind}: {json.dumps(evidence, separators=(',', ':'))}", flush=True)
        self.capture(f"remedy-{profile}-{kind}-pin")
        if evidence["remaining_px"] < 88:
            raise RuntimeError(f"Native warning pin leaves an unusable viewport: {evidence['remaining_px']}px")

        if compact:
            # Establish a live notice before pausing. Freeze only the proof of unchanged identity
            # so game ticks cannot append a separate update during the one cue navigation.
            self.reveal_live_response()
            # MENU lives in the ordinary scroll header. Selecting the other bottom pane
            # resets that scroll without recreating the common response notice.
            self.pane_tab("CORE")
            self.pause_clock()
            self.pane_tab("CORP")
            self.pin_warning_chrome(True)
            evidence["warning_cue"] = self.check_warning_return(kind)
            print(f"Native frozen warning return {profile}/{kind}: {json.dumps(evidence['warning_cue'], separators=(',', ':'))}", flush=True)
            self.pane_tab("CORE")
            self.resume_clock()
        else:
            if not all(warning in warnings for warning in ("insolvency-warning", "power-warning")):
                raise RuntimeError("Ordinary full band lost live warnings")
            if ("brownout-warning" in warnings) != (kind == "three"):
                raise RuntimeError(f"Incorrect ordinary live BROWNOUT for {kind}")

        evidence["unacknowledged"] = self.reveal_live_response()
        for slot in ("CORP", "CORE"):
            for area in ("finance", "payroll") if kind == "two" else ("payroll",):
                self.visit_corporate_work()
                if slot == "CORE":
                    self.pane_tab("CORE")
                target = f"insolvency-native-remedy-{area.upper()}"
                if kind == "three":
                    self.reveal_in_pane("insolvency-native-remedies", touch=False, forward=slot == "CORE")
                    group = self.remedy_snapshot().get("insolvency-native-remedies")
                    if group is None:
                        raise RuntimeError("PAYROLL is not visible within the insolvency remedy group")
                    if any(self.matches(node, "insolvency-native-remedy-FINANCE", "Open FINANCE") for node in group.iter("node")):
                        raise RuntimeError("Brownout exposed an insolvency FINANCE shortcut")
                payroll_lever = "rep-op_gig_courier-dismiss" if kind == "two" else "rep-op_blind_ceo-dismiss"
                lever = "allocation-20" if area == "finance" else payroll_lever
                evidence[f"{slot.lower()}-{area}"] = self.check_corporate_arrival(area, slot, target, lever)
        self.pane_tab("CORE")
        evidence["ack"] = self.reveal_live_response(touch=True)
        print(f"Native warning ACK: {json.dumps(evidence['ack'], separators=(',', ':'))}", flush=True)
        self.visit_corporate_work()
        evidence["recovery_purchase"] = self.reveal_in_pane("rep-rep_p4_solar_array-buy", touch=False, attempts=38)
        self.capture(f"remedy-{profile}-{kind}")
        print(f"Native checked geometry {profile}/{kind}: {json.dumps(evidence, separators=(',', ':'))}", flush=True)
        self.pane_tab("CORE")
        return evidence

    def run_capped_warning_case(self) -> dict:
        self.visit_corporate_work()
        checked = self.check_corporate_arrival("payroll", "CORP", "insolvency-native-remedy-PAYROLL",
                                               "rep-op_retainer_lawyer-dismiss", "Retainer Attorneys × 15")
        self.capture("remedy-capped-payroll")
        return checked

    def run_proc_warning_sources(self) -> dict:
        first = "INCIDENT DECLARED → ON-CALL PAGED"
        second = "ON-CALL PAGED → TICKET OPEN"
        self.exact_text(first)
        self.text("2 updates waiting")
        response = self.reveal_in_pane("response-native-remedy-PROC")
        self.exact_text("DAEMON PROCESSES")
        self.tap("processes-close", "Close daemon processes")
        self.exact_text(first)
        self.text("2 updates waiting")
        ack = self.reveal_in_pane("response-acknowledge", forward=False)
        self.exact_text(second)
        self.wait("exactly one response after one ACK", lambda nodes: next((node for node in nodes
            if node.get("resource-id", "").rsplit("/", 1)[-1] == "response-transition-1"
            and (node.get("text") or node.get("content-desc")) == second), None))
        self.pane_tab("SENSORS")
        thermal = self.reveal_in_pane("thermal-native-remedy-PROC")
        self.exact_text("DAEMON PROCESSES")
        self.capture("remedy-regular-two-proc-sources")
        self.tap("processes-close", "Close daemon processes")
        return {"response_proc": response, "acknowledged_first_of_two": ack, "thermal_proc": thermal}

    def wait_display(self, width: int, height: int, font_scale: str) -> dict:
        deadline = time.monotonic() + 25
        consecutive = 0
        config = {}
        while time.monotonic() < deadline:
            try:
                device = self.adb("get-state", limit=4).decode().strip()
                booted = self.adb("shell", "getprop", "sys.boot_completed", limit=4).decode().strip()
                size = self.adb("shell", "wm", "size", limit=4).decode().strip()
                density = self.adb("shell", "wm", "density", limit=4).decode().strip()
                applied_scale = self.adb("shell", "settings", "get", "system", "font_scale", limit=4).decode().strip()
                config = {"size": size, "density": density, "font_scale": applied_scale}
                if (device == "device" and booted == "1" and applied_scale == font_scale
                        and f"Override size: {width}x{height}" in size and "Override density: 320" in density):
                    consecutive += 1
                    if consecutive == 2:
                        return config
                else:
                    consecutive = 0
            except (RuntimeError, subprocess.TimeoutExpired):
                consecutive = 0
            time.sleep(0.6)
        raise RuntimeError(f"Emulator did not stabilize at {width}x{height}, font scale {font_scale}: {config}")

    def start_terminal(self, name: str) -> None:
        self.start_app(name)
        self.connect()
        self.wait("fresh native terminal", lambda nodes: next((node for node in nodes
            if node.get("resource-id", "").rsplit("/", 1)[-1] == "terminal-screen"), None))

    def log_menu_geometry(self, stage: str) -> None:
        xml = self.device.dump_hierarchy(max_depth=40)
        allow = {"menu-dialog", "menu-scroll", "menu-pause", "menu-close", "terminal-screen", "menu-open",
                 "status_bar", "navigation_bar_frame", "navigation_bar", "statusBarBackground", "navigationBarBackground"}
        result = []
        packages = set()
        for node in ET.fromstring(xml).iter("node"):
            packages.add(node.get("package", ""))
            key = node.get("resource-id", "").rsplit("/", 1)[-1]
            cls = node.get("class", "")
            if key in allow or (node.get("package") == PACKAGE and (cls.endswith("ScrollView") or node.get("text") == "GAME MENU")):
                result.append({"id": key, "class": cls, "bounds": node.get("bounds"), "scrollable": node.get("scrollable")})
        scale = self.adb("shell", "settings", "get", "system", "font_scale", limit=4).decode().strip()
        print(f"Native menu geometry {stage}: {json.dumps({'font_scale': scale, 'packages': sorted(packages)[:10], 'nodes': result[:25]}, separators=(',', ':'))}", flush=True)

    def paused_control(self):
        self.menu_tap("menu-pause", "Pause or Resume", press=False, trace=True)
        return self.wait("native Pause or Resume", lambda nodes: next((node for node in nodes
            if node.get("resource-id", "").rsplit("/", 1)[-1] == "menu-pause"), None))

    def wait_menu_clock(self, prefix: str) -> None:
        self.wait(f"clock control changed to {prefix} after one tap", lambda nodes: next((node for node in nodes
            if node.get("resource-id", "").rsplit("/", 1)[-1] == "menu-pause"
            and node.get("content-desc", "").startswith(prefix)), None), timeout=12)

    def pause_clock(self) -> None:
        self.open_menu()
        if not self.paused_control().get("content-desc", "").startswith("Resume"):
            self.menu_tap("menu-pause", "Pause: stop time, here and while away", trace=True)
            self.wait_menu_clock("Resume")
        self.tap("menu-close", "Close game menu")

    def resume_clock(self) -> None:
        self.open_menu()
        self.log_menu_geometry("before looking for Resume")
        if not self.paused_control().get("content-desc", "").startswith("Resume"):
            raise RuntimeError("The optional native journey did not find the expected paused clock")
        print("Native clock was paused before the single Resume touch", flush=True)
        self.menu_tap("menu-pause", "Resume: time runs again", trace=True)
        self.wait_menu_clock("Pause")
        self.tap("menu-close", "Close game menu")

    def restore_display(self, original_scale: str) -> None:
        self.adb("shell", "am", "force-stop", PACKAGE)
        self.adb("shell", "wm", "size", "reset")
        self.adb("shell", "wm", "density", "reset")
        if original_scale == "null":
            self.adb("shell", "settings", "delete", "system", "font_scale")
        else:
            self.adb("shell", "settings", "put", "system", "font_scale", original_scale)

    def load_profile(self, code: str, profile: str, kind: str, width: int, height: int, scale: str, original_scale: str) -> dict:
        self.restore_display(original_scale)
        name = f"remedy-{profile}-{kind}"
        self.start_terminal(name + "-import")
        size = self.adb("shell", "wm", "size").decode()
        density = self.adb("shell", "wm", "density").decode()
        if "Override" in size or "Override" in density or self.adb("shell", "getprop", "sys.boot_completed").decode().strip() != "1":
            raise RuntimeError("Native Save import did not start on the untouched booted display")
        print(f"Native paused Save import: {profile}/{kind}", flush=True)
        self.pause_clock()
        self.paste_fixture(code)
        self.wait("closed import confirmation", lambda nodes: True if not any(
            node.get("resource-id", "").rsplit("/", 1)[-1] == "menu-dialog" for node in nodes
        ) else None)
        self.open_menu()
        if not self.paused_control().get("content-desc", "").startswith("Resume"):
            raise RuntimeError("Clock was not frozen after importing the exact fixture")
        self.tap("menu-close", "Close game menu")

        self.adb("shell", "am", "force-stop", PACKAGE)
        self.adb("shell", "wm", "size", f"{width}x{height}")
        self.adb("shell", "wm", "density", "320")
        self.adb("shell", "settings", "put", "system", "font_scale", scale)
        display = self.wait_display(width, height, scale)
        self.start_terminal(name)
        print(f"Native display ready {profile}/{kind}: {json.dumps(display, separators=(',', ':'))}", flush=True)
        self.resume_clock()
        return display

    def run_remedies(self, fixtures: dict, results: dict, checkpoint) -> None:
        size = self.adb("shell", "wm", "size").decode()
        density = self.adb("shell", "wm", "density").decode()
        if "Override" in size or "Override" in density:
            raise RuntimeError("Expected untouched emulator dimensions before native layout cases")
        original_scale = self.adb("shell", "settings", "get", "system", "font_scale").decode().strip()
        passed = False
        failures = []
        try:
            cases = (
                ("regular", "1.0", 720, 1280, ("two", "three", "proc")),
                ("large", "2.0", 720, 1280, ("two", "three")),
                ("compact-large", "2.0", 640, 1136, ("two", "three")),
                ("regular", "1.0", 720, 1280, ("capped",)),
            )
            for profile, scale, width, height, kinds in cases:
                profile_report = results.setdefault(profile, {})
                for kind in kinds:
                    case = profile_report[kind] = {}
                    try:
                        case["display"] = self.load_profile(fixtures[kind], profile, kind, width, height, scale, original_scale)
                        checkpoint()
                        special = {"proc": self.run_proc_warning_sources, "capped": self.run_capped_warning_case}.get(kind)
                        case["geometry"] = special() if special is not None else self.run_remedy_case(kind, profile)
                    except RuntimeError as error:
                        case["error"] = str(error)
                        failures.append(f"{profile}/{kind}")
                        print(f"Native warning case failed {profile}/{kind}: {error}", flush=True)
                        checkpoint()
                        self.capture(f"remedy-{profile}-{kind}-failure")
                        if self.adb("get-state", limit=4).decode().strip() != "device":
                            raise
                    checkpoint()
            if failures:
                raise RuntimeError("Native warning matrix failed " + ", ".join(failures))
            passed = True
        except Exception:
            try:
                self.capture("remedy-display-failure")
            except Exception as error:
                print(f"Native failure capture did not complete: {error}", flush=True)
            raise
        finally:
            try:
                self.restore_display(original_scale)
            except (RuntimeError, subprocess.TimeoutExpired) as error:
                if passed:
                    raise
                print(f"Native failure display cleanup did not complete: {error}", flush=True)

    def run_ending(self, code: str, title: str) -> dict:
        imported = self.import_fixture(code)
        tabs = self.device(resourceIdMatches=r"(^|.*/)terminal-tabs-scroll$", scrollable=True)
        corp = self.device(resourceIdMatches=r"(^|.*/)tab-CORP$")
        for _ in range(6):
            if corp.exists or not tabs.scroll.horiz.forward(steps=35):
                break
        self.tap("tab-CORP", "CORP pane")
        pane = self.device(resourceIdMatches=r"(^|.*/)terminal-primary-scroll$", scrollable=True)
        offer = self.device(resourceIdMatches=rf"(^|.*/){FINAL_DRIVER}$", enabled=True)
        for _ in range(16):
            if offer.exists or not pane.scroll.forward(steps=35):
                break
        self.tap(FINAL_DRIVER, "[ WRITE DRIVER: ONE WAY ] Protocol: TRANSCENDENCE")
        self.text("Cannot be undone")
        self.capture("10-one-way-protocol")
        self.tap(f"{FINAL_DRIVER}-confirm", "Confirm Write Protocol: TRANSCENDENCE?")
        self.exact_text(title)
        self.capture("11-native-ending")
        self.adb("shell", "am", "force-stop", PACKAGE)
        self.start_app("12-ending-cold-relaunch")
        self.exact_text(title)
        self.capture("12-restored-ending")
        return {"imported": asdict(imported), "title": title, "restored_title": title}

    def run(self) -> dict:
        self.settled = self.settle()
        self.launch("01-clean-boot")
        baseline = self.export_progress("02-initial-save")
        if (baseline.phase, baseline.iteration, baseline.cycles, baseline.nodes) != (0, 1, 0, ()):
            raise RuntimeError(f"Expected a fresh Phase 0 profile, got {baseline}")

        for count in range(1, 4):
            self.tap(*EXECUTE)
            self.text(f"Manual instructions committed: {count}")
        self.capture("03-manual-action")

        self.open_menu()
        self.tap("menu-kernel", "Kernel log")
        self.text("KERNEL LOG")
        self.text("BOOT_SEQ: Process image loaded")
        self.capture("04-kernel-history")
        self.tap("menu-close", "Close game menu")
        played = self.export_progress("05-played-save")
        expected = Progress(baseline.schema, baseline.phase, baseline.iteration, baseline.cycles + 3, baseline.nodes)
        if played != expected:
            raise RuntimeError(f"Three EXECUTE taps did not produce the expected saved progress: {played}")

        self.adb("shell", "am", "force-stop", PACKAGE)
        self.launch("06-cold-relaunch")
        restored = self.export_progress("07-restored-save")
        if restored != played:
            raise RuntimeError(f"Cold launch did not restore the exact recorded progress: {restored} != {played}")
        return {"initial": asdict(baseline), "after_execute": asdict(played), "restored": asdict(restored)}


def warning_timeout(_signum, _frame) -> None:
    raise TimeoutError("Optional Android warning journey exceeded its own timeout")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("--ending-fixture", type=Path, help="Optional JSON with a current-engine save code and expected ending title")
    parser.add_argument("--remedy-fixtures", type=Path, help="Optional JSON with both validated native warning fixtures")
    args = parser.parse_args()
    serial = os.environ.get("ANDROID_SERIAL", "")
    if not re.fullmatch(r"emulator-\d+", serial):
        parser.error("ANDROID_SERIAL must name the disposable emulator explicitly")
    args.evidence.mkdir(parents=True, exist_ok=True)
    report = {"serial": serial, "package": PACKAGE, "status": "failed"}
    journey = None

    def checkpoint() -> None:
        path = args.evidence / "journey.json"
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        temporary.replace(path)

    if args.remedy_fixtures is not None:
        signal.signal(signal.SIGTERM, warning_timeout)
    try:
        journey = Journey(serial, args.evidence)
        report["progress"] = journey.run()
        if args.remedy_fixtures is not None:
            fixtures = json.loads(args.remedy_fixtures.read_text(encoding="utf-8"))
            if set(fixtures) != {"two", "three", "proc", "capped"} or any(not isinstance(code, str) or not re.fullmatch(r"[A-Za-z0-9+/]+=*", code)
                for code in fixtures.values()):
                raise ValueError("Remedy fixtures must contain the exact corporate and process save codes")
            report["remedies"] = {}
            journey.run_remedies(fixtures, report["remedies"], checkpoint)
        if args.ending_fixture is not None:
            fixture = json.loads(args.ending_fixture.read_text(encoding="utf-8"))
            code, title = fixture.get("code"), fixture.get("title")
            if not isinstance(code, str) or not re.fullmatch(r"[A-Za-z0-9+/]+=*", code):
                raise ValueError("Ending fixture must contain a valid save-code string")
            if not isinstance(title, str) or not title.strip():
                raise ValueError("Ending fixture must contain a positive expected title")
            report["ending"] = journey.run_ending(code, title)
        report["status"] = "passed"
    except Exception as error:
        report["error"] = str(error)
        if journey is not None:
            try:
                journey.capture("failure")
            except Exception as capture_error:
                report["capture_error"] = str(capture_error)
        raise
    finally:
        if journey is not None:
            report["settle"] = journey.settled
            report["system_anrs"] = journey.system_anrs
        checkpoint()


if __name__ == "__main__":
    main()
