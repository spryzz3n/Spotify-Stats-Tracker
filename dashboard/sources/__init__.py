"""Where plays come from. Each source has plays(), now() and version()."""

from .demo import DemoSource
from .live import LiveSource

__all__ = ["DemoSource", "LiveSource"]
