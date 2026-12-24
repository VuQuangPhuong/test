"""Tóm tắt kết quả `am instrument -r`. Thoát mã 1 nếu có test trượt hoặc tiến trình bị crash."""
import re, sys
s = open(sys.argv[1], errors="replace").read()
ok = bad = 0
for m in re.finditer(r"(.*?)INSTRUMENTATION_STATUS_CODE: (-?\d+)", s, re.S):
    if m[2] == "1":
        continue
    cls = re.search(r"STATUS: class=\S+\.(\w+)", m[1]); name = re.search(r"STATUS: test=(\S+)", m[1])
    label = f"{cls and cls[1]}.{name and name[1]}"
    if m[2] == "0":
        ok += 1; print("ĐẠT  ", label)
    else:
        bad += 1; print("TRƯỢT", label)
        st = re.search(r"STATUS: stack=(.*?)(?=INSTRUMENTATION_STATUS)", m[1], re.S)
        if st:
            print("\n".join("      " + l for l in st[1].splitlines()[:10]))
done = "INSTRUMENTATION_CODE: -1" in s and "Process crashed" not in s
print(f"Test tự động: {ok} đạt, {bad} trượt" + ("" if done else ", TIẾN TRÌNH TEST KHÔNG HOÀN TẤT"))
if not done:
    print(s[-1500:])
sys.exit(0 if done and not bad and ok else 1)
