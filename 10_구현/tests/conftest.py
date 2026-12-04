# 모든 테스트가 앱을 import하기 전에 기준선 상태 파일을 임시 경로로 돌린다 (실제 데모 상태 오염 방지)
import os
import tempfile
from pathlib import Path

os.environ["THRESHOLD_STATE_PATH"] = str(Path(tempfile.mkdtemp()) / "threshold_state.json")
