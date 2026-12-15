"""Stand-in for uiautomator2 so tests can load the journey without the CI driver; connect() is never called."""


class exceptions:  # noqa: N801 - mirrors the real module's attribute name
    class UiAutomationNotConnectedError(Exception):
        pass


def connect(serial):
    raise RuntimeError(f"the journey harness never connects a device ({serial})")
