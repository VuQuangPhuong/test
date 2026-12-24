#!/usr/bin/env bash
# Chạy trên máy ảo CI. Bước 1: test tự động (bản debug). Bước 2: kịch bản người dùng trên bản release đã tối ưu.
set -u
cd "$(dirname "$0")/.."
OUT=ci-out; mkdir -p $OUT; command -v ffmpeg >/dev/null || sudo apt-get install -y -qq ffmpeg >/dev/null; : > $OUT/e2e.txt
PKG=com.vtp.music; MUSIC="/sdcard/Music/VTP Music"; FAILED=0
adb shell settings put global stay_on_while_plugged_in 0
adb shell settings put global hide_error_dialogs 1 # hộp thoại ANR của launcher máy ảo che mất ứng dụng
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1

if [ "${E2E_ONLY:-0}" = 0 ]; then
echo "::group::Test tự động"
adb install -r -g app/build/outputs/apk/debug/app-debug.apk && adb install -r -g app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell mkdir -p /sdcard/Download/shots
timeout 1200 adb shell am instrument -w -r $PKG.test/androidx.test.runner.AndroidJUnitRunner > $OUT/instrument.txt 2>&1
python3 scripts/ci_report.py $OUT/instrument.txt | tee $OUT/instrument-summary.txt || FAILED=1
adb logcat -d > $OUT/logcat-instrument.txt
adb pull /sdcard/Android/data/$PKG/files/shots $OUT/shots >/dev/null 2>&1
echo "::endgroup::"
adb uninstall $PKG.test >/dev/null; fi
: >> $OUT/instrument-summary.txt; adb uninstall $PKG >/dev/null; adb shell rm -rf "'$MUSIC'"

check() { if eval "$2"; then echo "ĐẠT   $1" | tee -a $OUT/e2e.txt; else echo "TRƯỢT $1" | tee -a $OUT/e2e.txt; FAILED=1; diag; N=$((${N:-0}+1)); adb exec-out screencap -p > "$OUT/truot-$N.png"; fi; }
wait_for() { for _ in $(seq "$1"); do eval "$2" && return 0; sleep 1; done; return 1; }
shot() { sleep 2; adb exec-out screencap -p > "$OUT/$1.png"; }
session() { adb shell dumpsys media_session | grep -A40 "package=$PKG" | grep -m1 -oE "state=(PlaybackState \{state=)?[A-Z]*\(?[0-9]\)?, position=[0-9]+"; }
playing() { session | grep -qE "state=(PLAYING\()?3"; }
paused() { session | grep -qE "state=(PAUSED\()?2"; }
pos() { session | grep -oE "[0-9]+$"; }
files() { adb shell "ls '$MUSIC' 2>/dev/null" | tr -d '\r'; }
count() { [ "$(files | grep -c .)" = "$1" ]; }
offline() { adb shell svc wifi disable; adb shell svc data disable; }
online() { adb shell svc wifi enable; adb shell svc data enable; }
# Ghi chẩn đoán vào nhật ký job khi một mục trượt.
diag() { echo "--- chẩn đoán"; files; session; adb logcat -d -t 400 | grep -E "VtpTasks|VtpPlayer|WM-Worker|AndroidRuntime|AudioFocus|HardeningEnforcer" | tail -12; adb shell dumpsys media_session | grep -E "package=|state=" | head -6; }
share() { adb shell am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "'$1'" -n $PKG/.MainActivity >/dev/null; }

# File nguồn: video và bài hát dài, tên có dấu, phục vụ từ máy chủ web cục bộ (10.0.2.2 trong máy ảo).
WWW=$(mktemp -d); A=app/src/androidTest/assets
cp $A/video.webm "$WWW/Có Chắc Yêu Là Đây - Sơn Tùng M-TP (Official MV).webm"; cp $A/tagged.mp3 "$WWW/hai.mp3"; cp $A/corrupt.mp3 "$WWW/hong.mp3"
python3 - "$WWW/Bài dài 10 phút.wav" <<'P'
import math,struct,sys,wave
w=wave.open(sys.argv[1],'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(22050)
one=b''.join(struct.pack('<hh',int(9000*math.sin(2*math.pi*220*i/22050)),int(9000*math.sin(2*math.pi*330*i/22050))) for i in range(22050))
for _ in range(600): w.writeframesraw(one)
w.close()
P
echo "<html>trang web</html>" > "$WWW/trang.html"
python3 scripts/ci_server.py "$WWW" $OUT/server.log & WEB=$!
URL=http://10.0.2.2:8000

echo "::group::Kịch bản người dùng (bản release)"
adb logcat -c
# Ưu tiên đúng file APK phát hành (chỉ ARM64, máy ảo tự dịch lệnh); không cài được thì dùng bản x86_64 vừa build từ cùng mã nguồn.
echo "ABI máy ảo: $(adb shell getprop ro.product.cpu.abilist)"
if adb install -g release/VTP-Music-v1.0.0.apk; then echo "Kiểm thử file phát hành: $(sha256sum release/VTP-Music-v1.0.0.apk)" | tee -a $OUT/e2e.txt
else echo "Kiểm thử bản release x86_64 build từ cùng mã nguồn" | tee -a $OUT/e2e.txt; adb install -g app/build/outputs/apk/release/app-release.apk; fi
adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 6; shot 01-trang-chu
check "Mở ứng dụng bản release" "adb shell pidof $PKG >/dev/null"

share "https://youtu.be/knW7-x7Y7RE?si=chiase"; sleep 10; shot 02-chia-se-youtube
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > $OUT/ui-youtube.xml
check "1. Nhận link chia sẻ từ YouTube, đọc đúng tiêu đề, không tải trái phép" "grep -q 'HÃY TRAO CHO ANH' $OUT/ui-youtube.xml && count 0"

share "$URL/C%C3%B3%20Ch%E1%BA%AFc%20Y%C3%AAu%20L%C3%A0%20%C4%90%C3%A2y%20-%20S%C6%A1n%20T%C3%B9ng%20M-TP%20(Official%20MV).webm"
check "4-6. Chia sẻ link được phép: tải, tách MP3, tên tiếng Việt có dấu" "wait_for 90 'count 1' && files | grep -qxF 'Có Chắc Yêu Là Đây - Sơn Tùng M-TP (Official MV).mp3'"
shot 03-tai-xong

share "$URL/trang.html"; sleep 6; check "19. Link không phải nhạc bị từ chối, không tạo file" "count 1"
share "$URL/hong.mp3"; sleep 12; check "20. File hỏng báo thất bại, không tạo file" "count 1"

offline; sleep 5; share "$URL/hai.mp3"; sleep 5; shot 04-mat-mang
check "3. Nhận link khi mất mạng: xếp hàng, chưa tải" "count 1"
online; check "3b. Có mạng trở lại thì tự tải" "wait_for 150 'count 2'"

share "$URL/B%C3%A0i%20d%C3%A0i%2010%20ph%C3%BAt.wav"; sleep 6; offline; sleep 6
check "9. Mất mạng giữa chừng: chưa có file dở dang trong thư viện" "count 2"
online; check "9b. Có mạng thì tải tiếp và chuyển đổi 10 phút âm thanh" "T0=\$SECONDS; wait_for 420 'count 3'; R=\$?; echo \"  mất \$((SECONDS-T0)) giây\"; [ \$R = 0 ]"
check "9c. Tải nối tiếp từ chỗ dừng, không tải lại từ đầu" "grep wav $OUT/server.log | grep -qE 'từ=[1-9][0-9]{5,}'"; cat $OUT/server.log
adb pull "$MUSIC" $OUT/ >/dev/null 2>&1; for f in "$OUT/VTP Music"/*; do echo "$(basename "$f")"; ffprobe -v error -show_entries format=duration,bit_rate:format_tags=title,artist -of compact "$f"; done | tee -a $OUT/e2e.txt
sleep 4

# Mở bài mới nhất từ trang chủ bằng cách tìm vị trí của nó trên màn hình.
tap() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > $OUT/ui.xml; local p; p=$(python3 scripts/ci_find.py $OUT/ui.xml "$1") && adb shell input tap $p || { echo "không thấy nút: $1"; python3 scripts/ci_find.py $OUT/ui.xml --list; return 1; }; }
adb shell am start -n $PKG/.MainActivity >/dev/null; sleep 2; tap "Trang chủ"; sleep 3; tap "Bài dài 10 phút"; sleep 5
check "Phát nhạc" "wait_for 15 playing"; tap "Bài dài 10 phút"; sleep 2; shot 05-trang-chu-co-nhac

adb shell input keyevent 223; sleep 3; P1=$(pos); sleep 1
check "11. Tắt màn hình vẫn phát" "wait_for 5 playing && adb shell dumpsys power | grep -q 'mWakefulness=\(Asleep\|Dozing\)'"
adb shell cmd connectivity airplane-mode enable; sleep 5; check "12. Chế độ máy bay vẫn phát" playing; adb shell cmd connectivity airplane-mode disable
adb shell dumpsys deviceidle force-idle >/dev/null; sleep 240; check "17. Nghe liên tục 4 phút, màn hình tắt, máy ở chế độ Doze" playing; adb shell dumpsys deviceidle unforce >/dev/null
adb shell input keyevent 224; adb shell wm dismiss-keyguard; sleep 2

# Sau chế độ máy bay phải chờ máy ảo bắt lại sóng, nếu không cuộc gọi không bao giờ tới.
ringing() { adb shell dumpsys telephony.registry | grep -q "mCallState=1"; }
for _ in 1 2 3 4 5 6; do adb emu gsm call 0901234567 >/dev/null; wait_for 10 ringing && break; adb emu gsm cancel 0901234567 >/dev/null; sleep 5; done
check "16. Có cuộc gọi đến thì tạm dừng" "ringing && wait_for 15 '! playing'"
adb emu gsm cancel 0901234567 >/dev/null; check "16b. Hết cuộc gọi thì phát tiếp" "wait_for 20 playing"
adb root >/dev/null 2>&1; sleep 4; adb wait-for-device
adb shell am broadcast -a android.media.AUDIO_BECOMING_NOISY >/dev/null; check "15. Ngắt tai nghe thì tạm dừng" "wait_for 10 paused"
adb shell input keyevent 126; check "14. Nút Play trên tai nghe Bluetooth" "wait_for 10 playing"
adb shell input keyevent 127; check "14b. Nút Pause trên tai nghe Bluetooth" "wait_for 10 paused"

adb logcat -d > $OUT/logcat-e2e.txt
adb reboot; adb wait-for-device; wait_for 180 '[ "$(adb shell getprop sys.boot_completed | tr -d "\r")" = 1 ]'; sleep 5; adb shell wm dismiss-keyguard # mở sớm, khi bộ nhớ có thể chưa sẵn sàng
adb shell am start -W -n $PKG/.MainActivity >/dev/null; sleep 8; adb logcat -d | grep VtpPlayer | head -3; shot 06-sau-khoi-dong-lai
sleep 10; tap "Phát"; check "13. Khởi động lại máy, mở ứng dụng và nghe tiếp" "wait_for 15 playing"
check "13b. Ghi nhớ vị trí đang nghe" "[ \"\$(pos)\" -gt 60000 ]"
sleep 2; adb shell am start -n $PKG/.MainActivity -a com.vtp.music.PLAYER >/dev/null; sleep 3; shot 07-dang-phat

adb uninstall $PKG >/dev/null; check "18. Gỡ ứng dụng, file nhạc vẫn còn" "count 3"
adb logcat -d >> $OUT/logcat-e2e.txt
check "Không có lỗi crash" "! grep -A3 'FATAL EXCEPTION' $OUT/logcat-e2e.txt | grep -q $PKG"
echo "::endgroup::"
kill $WEB
echo "::group::Ảnh chụp màn hình"
for f in $OUT/*.png $OUT/shots/*.png; do [ -f "$f" ] && ffmpeg -v error -y -i "$f" -vf scale=432:-2 -q:v 6 /tmp/s.jpg </dev/null && echo "IMG $(basename "$f" .png) $(base64 -w0 /tmp/s.jpg)"; done
echo "::endgroup::"
echo "===== TỔNG KẾT ====="; cat $OUT/instrument-summary.txt $OUT/e2e.txt
exit $FAILED
