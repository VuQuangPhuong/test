"""In tọa độ tâm của phần tử có text hoặc content-desc khớp, từ file uiautomator dump."""
import re, sys, xml.etree.ElementTree as E
if sys.argv[2] == "--list":
    print([n.get("text") or n.get("content-desc") for n in E.parse(sys.argv[1]).iter("node") if n.get("text") or n.get("content-desc")])
    sys.exit()
best = None
for n in E.parse(sys.argv[1]).iter("node"):
    if sys.argv[2] in (n.get("text"), n.get("content-desc")):
        a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds")))
        if c > a and d > b and best is None:
            best = ((a + c) // 2, (b + d) // 2)
if not best:
    sys.exit(1)
print(*best)
