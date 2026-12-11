# upload_state.py

_is_cancelled = False

def set_cancelled(value: bool):
    global _is_cancelled
    _is_cancelled = value

def is_cancelled() -> bool:
    return _is_cancelled