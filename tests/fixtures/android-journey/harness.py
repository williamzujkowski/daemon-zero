"""Run the real Android journey's ANR handling (#737) against a fake emulator, adb and clock; print JSON.

Usage: harness.py <scenario>. The scenario names the error windows on screen and whether a Wait answer clears them.
"""

import importlib.util
import json
from pathlib import Path
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(Path(__file__).resolve().parent / "stub"), str(ROOT / "scripts")]
spec = importlib.util.spec_from_file_location("journey", ROOT / "scripts" / "android-release-journey.py")
journey = importlib.util.module_from_spec(spec)
spec.loader.exec_module(journey)

PACKAGE = journey.PACKAGE
APP = f'<hierarchy><node package="{PACKAGE}" text="BOOT SEQUENCE" bounds="[42,540][1038,600]"/></hierarchy>'
DIALOG = ('<hierarchy><node package="{p}" text="BOOT SEQUENCE" bounds="[42,540][1038,600]"/>'
          '<node package="android" resource-id="android:id/aerr_close" bounds="[70,1200][1010,1330]"/>'
          '<node package="android" resource-id="android:id/aerr_wait" bounds="[70,1330][1010,1460]"/></hierarchy>')
# Whatever the dialog covers is hidden from UI Automator, as on 9a0d9de and 2a6cbbf.
COVERED = DIALOG.replace('<node package="{p}" text="BOOT SEQUENCE" bounds="[42,540][1038,600]"/>', "")
# An app node that carries the Wait button's resource id, ahead of the real one: only the `android` button is tapped.
DECOY = COVERED.replace("<hierarchy>", f'<hierarchy><node package="{PACKAGE}" resource-id="android:id/aerr_wait" bounds="[0,0][100,100]"/>')

SCENARIOS = {
    # windows: (kind, process); clears: a Wait answer removes the dialog.
    "system-once": ([("Application Not Responding", "com.android.systemui")], True),
    "system-returning": ([("Application Not Responding", "system")], False),
    "app": ([("Application Not Responding", PACKAGE)], True),
    "app-sub": ([("Application Not Responding", f"{PACKAGE}:remote")], True),
    "app-crash": ([("Application Error", PACKAGE)], True),
    "system-beside-crash": ([("Application Not Responding", "system"), ("Application Error", "com.android.phone")], True),
    "unidentified": ([], True),
    "system-under-app-decoy": ([("Application Not Responding", "com.android.systemui")], True),
    "clean": (None, True),
}


class Clock:
    def __init__(self):
        self.now = 0.0

    def monotonic(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds


class FakeDevice:
    def __init__(self, windows, clears, covered=COVERED):
        self.windows = windows
        self.clears = clears
        self.covered = covered
        self.taps = []

    def dialog(self):
        return self.windows is not None

    def adb(self, *args, **_kwargs):
        if args[:2] == ("shell", "getprop"):
            return b"1\n" if args[2] == "sys.boot_completed" else b"stopped\n"
        if args[:3] == ("shell", "dumpsys", "window"):
            listed = self.windows or []
            return "".join(f"  Window #{i} Window{{a{i}f u0 {kind}: {process}}}:\n"
                           for i, (kind, process) in enumerate(listed)).encode()
        if args[:3] == ("shell", "input", "tap"):
            self.taps.append([int(args[3]), int(args[4])])
            if self.clears:
                self.windows = None
            return b""
        if args[:2] == ("exec-out", "screencap"):
            return b"\x89PNG\r\n\x1a\nfake"
        raise AssertionError(f"unexpected adb call {args}")

    def dump_hierarchy(self, max_depth=0):
        return self.covered if self.dialog() else APP


def run(name):
    windows, clears = SCENARIOS[name]
    clock = Clock()
    journey.time.monotonic = clock.monotonic
    journey.time.sleep = clock.sleep
    result = {}
    for entry in ("settle", "wait"):
        device = FakeDevice(None if windows is None else list(windows), clears, DECOY if name.endswith("-decoy") else COVERED)
        with tempfile.TemporaryDirectory() as evidence:
            subject = journey.Journey.__new__(journey.Journey)
            subject.serial, subject.evidence, subject.last_xml = "emulator-5580", Path(evidence), ""
            subject.system_anrs, subject.refused_anr, subject.settled = [], False, None
            subject.adb, subject.device = device.adb, device
            outcome = {}
            try:
                if entry == "settle":
                    outcome["settle"] = subject.settle()
                subject.text("BOOT SEQUENCE")
                outcome["result"] = "matched"
            except RuntimeError as error:
                outcome["result"] = str(error)
            outcome["taps"] = device.taps
            outcome["answered"] = [answer["processes"] for answer in subject.system_anrs]
            outcome["evidence"] = sorted(path.name for path in Path(evidence).iterdir())
        result[entry] = outcome
    return result


if __name__ == "__main__":
    print(json.dumps(run(sys.argv[1])))
