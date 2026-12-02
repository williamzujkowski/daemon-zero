"""Drive the release APK through native views on one disposable, explicitly named emulator."""

import argparse
import base64
from dataclasses import asdict, dataclass
import json
import os
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

import uiautomator2


PACKAGE = "com.daemonzero.app"
ACTIVITY = f"{PACKAGE}/.MainActivity"
BOUNDS = re.compile(r"\[(\d+),(\d+)]\[(\d+),(\d+)]")
EXECUTE = ("manual-cycle", "[ EXECUTE_CLOCK_CYCLE ] Execute clock cycle")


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
        self.adb("get-state")
        self.device = uiautomator2.connect(serial)
        config = self.device.jsonrpc.getConfigurator()
        config["waitForIdleTimeout"] = 0
        applied = self.device.jsonrpc.setConfigurator(config)
        if applied["waitForIdleTimeout"] != 0:
            raise RuntimeError("UI Automator still waits for idle on the live terminal")

    def adb(self, *args: str, allow_absent: bool = False) -> bytes:
        result = subprocess.run(
            ["adb", "-s", self.serial, *args], capture_output=True, timeout=45, check=False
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
            except (ET.ParseError, uiautomator2.exceptions.UiAutomationNotConnectedError) as error:
                last_error = error
            time.sleep(0.25)
        detail = f"; hierarchy error: {last_error}" if last_error else ""
        raise RuntimeError(f"Timed out waiting for {description}{detail}")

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

    def launch(self, name: str) -> None:
        if self.adb("shell", "pidof", PACKAGE, allow_absent=True).strip():
            raise RuntimeError("Expected no running release process before cold launch")
        output = self.adb("shell", "am", "start", "-W", "-n", ACTIVITY).decode().strip()
        (self.evidence / f"{name}-launch.txt").write_text(output + "\n", encoding="utf-8")
        if not re.search(r"(?m)^Status: ok$", output):
            raise RuntimeError(f"Android failed to start {ACTIVITY}: {output}")
        self.text("BOOT SEQUENCE")
        self.wait("native EXECUTE control", lambda nodes: next(
            (node for node in nodes if self.matches(node, *EXECUTE) and node.get("enabled") == "true"), None
        ))
        self.capture(name)

    def run(self) -> dict:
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


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    args = parser.parse_args()
    serial = os.environ.get("ANDROID_SERIAL", "")
    if not re.fullmatch(r"emulator-\d+", serial):
        parser.error("ANDROID_SERIAL must name the disposable emulator explicitly")
    args.evidence.mkdir(parents=True, exist_ok=True)
    report = {"serial": serial, "package": PACKAGE, "status": "failed"}
    journey = None
    try:
        journey = Journey(serial, args.evidence)
        report["progress"] = journey.run()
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
        (args.evidence / "journey.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
