"""Where the pole finder keeps its files: POLES_WORK, or data/spikes/pointcloud/poles (not in git, about 10 GB while it runs)."""
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WORK = Path(os.environ.get("POLES_WORK", ROOT / "data" / "spikes" / "pointcloud" / "poles"))
WORK.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(HERE.parent))
