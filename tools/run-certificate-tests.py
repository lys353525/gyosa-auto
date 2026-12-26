#!/usr/bin/env python3
"""나이스에 없는 상장·증서 만들기 테스트 러너.

Node 가 있으면 node 로, 없으면 QuickJS 로 같은 테스트 파일을 실행합니다.
    python3 tools/run-certificate-tests.py
"""
import pathlib
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent


def run_node() -> bool:
    node = shutil.which("node") or shutil.which("nodejs")
    if not node:
        return False
    print(f"[node] {node}")
    proc = subprocess.run([node, str(HERE / "test-certificate-printer.js")], cwd=ROOT)
    return proc.returncode == 0


def run_quickjs() -> bool:
    import quickjs

    ctx = quickjs.Context()
    ctx.eval((ROOT / "static/tools/certificate-core.js").read_text(encoding="utf-8"))
    result = ctx.eval((ROOT / "tools/test-certificate-printer.js").read_text(encoding="utf-8"))
    print(result)
    return bool(result)


def main() -> int:
    if run_node():
        print("✅ 테스트 통과 (node)")
        return 0
    print("[quickjs] Node 가 없어 QuickJS 로 실행합니다.")
    try:
        ok = run_quickjs()
    except Exception as exc:  # noqa: BLE001
        print("❌ 테스트 실패\n" + str(exc))
        return 1
    if ok:
        print("✅ 테스트 통과 (quickjs)")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
