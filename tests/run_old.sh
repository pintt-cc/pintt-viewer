#!/bin/sh
# batch C 以前的檢查，改連 batch D 的測試環境再跑一次（不改原本的檔案）
set -u
cd "$(dirname "$0")"
T=$(pwd)
for f in bc_check.py bc_browser.py bc_viewer.py; do
  sed -e 's/56322/56426/g' -e 's/56320/56420/g' "$T/$f" > "old_$f"
  echo "=== $f"; PYTHONPATH=$T python3 "old_$f" 2>&1 | grep -E "^FAIL|^PASS [0-9]|passed|Traceback|Error" | tail -25
done
echo "=== regress_d.py"; python3 -I regress_d.py 2>&1 | tail -30
