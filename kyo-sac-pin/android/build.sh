#!/bin/bash
# Dựng APK. Cần: aapt, zipalign, apksigner, dalvik-exchange (apt), JDK, và
#   ANDROID_JAR  thư viện Android 14 (Maven: org.robolectric:android-all:14-robolectric-10818077)
#   FONT_DIR     thư mục files của gói npm @fontsource/be-vietnam-pro
#   KEYSTORE, KEYSTORE_PASS  khoá ký. Phải dùng cùng một khoá thì bản mới mới cài đè được bản cũ.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?}" "${FONT_DIR:?}" "${KEYSTORE:?}" "${KEYSTORE_PASS:?}"
export KEYSTORE_PASS
B=build; rm -rf $B; mkdir -p $B/{assets,gen,cls}
css=""
for w in 400 500 600 700; do for s in latin vietnamese; do
  cp "$FONT_DIR/be-vietnam-pro-$s-$w-normal.woff2" "$B/assets/$s-$w.woff2"
  r="U+0000-00FF,U+2000-206F"; [ $s = vietnamese ] && r="U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB"
  css+="@font-face{font-family:\"Be Vietnam Pro\";font-weight:$w;src:url($s-$w.woff2);unicode-range:$r}"
done; done
CSS="$css" python3 - ../index.html $B/assets/index.html <<'PY'
import os,re,sys
s=open(sys.argv[1]).read()
s,n=re.subn(r'<link[^>]*fonts\.googleapis\.com[^>]*>\n','',s); assert n==2
s=s.replace('<style>','<style>'+os.environ['CSS'],1)
open(sys.argv[2],'w').write(s)
PY
aapt package -f -m -J $B/gen -M AndroidManifest.xml -S res -A $B/assets -I "$ANDROID_JAR" -F $B/raw.apk
javac -nowarn -Xlint:-options -encoding UTF-8 --release 8 -cp "$ANDROID_JAR" -d $B/cls $(find java $B/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=$B/classes.dex $B/cls
(cd $B && aapt add raw.apk classes.dex >/dev/null)
zipalign -f -p 4 $B/raw.apk $B/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --min-sdk-version 26 --out $B/SacKyo.apk $B/aligned.apk
apksigner verify --min-sdk-version 26 --verbose $B/SacKyo.apk | head -5
