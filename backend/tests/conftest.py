"""Tests use their own empty storage folder, never the real one."""

import os
import tempfile

os.environ["TRUEODDS_STORAGE"] = tempfile.mkdtemp(prefix="trueodds-test-")
