"""Decide whether an ANR dialog on the CI emulator belongs to a system process and may be answered with Wait (#737).

Standard library only, so the specs run it without the journey's driver. AOSP titles each ANR dialog window
"Application Not Responding: <processName>" and each crash dialog "Application Error: <processName>".
"""

import json
import re
import sys

# WindowState.toString(): Window{<hash> u<user> <title>}. Process names contain no whitespace or braces.
_WINDOW = re.compile(r"Window\{[0-9a-f]+ u\d+ (Application Not Responding|Application Error): ([^\s{}]+)\}")


def dialog_windows(dump: str) -> tuple[list[str], list[str]]:
    """Return the processes named by ANR windows and by crash windows in `dumpsys window windows` output."""
    anr: set[str] = set()
    errors: set[str] = set()
    for kind, process in _WINDOW.findall(dump):
        (anr if kind == "Application Not Responding" else errors).add(process)
    return sorted(anr), sorted(errors)


def dismissible_anr(dump: str, package: str) -> list[str] | None:
    """The ANR processes to answer with Wait, or None when nothing may be dismissed.

    Fails closed: no identified ANR window, any crash window, or any ANR window whose process mentions the app
    (its main process or a `package:sub` process) means the dialog stays and the journey fails as before.
    """
    if not package:
        raise ValueError("package is required")
    anr, errors = dialog_windows(dump)
    if not anr or errors or any(package in process for process in anr):
        return None
    return anr


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("usage: android_system_anr.py <package> < dumpsys-window-windows.txt")
    dump = sys.stdin.read()
    anr, errors = dialog_windows(dump)
    print(json.dumps({"anr": anr, "errors": errors, "dismiss": dismissible_anr(dump, sys.argv[1])}))


if __name__ == "__main__":
    main()
