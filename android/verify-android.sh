#!/usr/bin/env bash
set -euo pipefail
apk="$(realpath "$1")"; testapk="$(realpath "$2")"; fixture="$(realpath "$3")"
package='app.substrate.anyway.preview'
test -c /dev/kvm
sudo chown "$(id -u)" /dev/kvm
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
tools="$sdk/cmdline-tools/latest/bin"
if [ ! -x "$tools/sdkmanager" ]; then tools="$(dirname "$(find "$sdk/cmdline-tools" -type f -path '*/bin/sdkmanager' | sort -V | tail -n 1)")"; fi
export PATH="$tools:$sdk/platform-tools:$PATH"
image='system-images;android-35;google_apis;x86_64'
"$tools/sdkmanager" --install 'emulator' 'platform-tools' "$image" 'build-tools;35.0.0'
"$sdk/build-tools/35.0.0/apksigner" verify --verbose "$apk"
"$sdk/build-tools/35.0.0/aapt" dump badging "$apk" | grep -F "package: name='$package' versionCode='2' versionName='0.1.1-preview'"
export ANDROID_USER_HOME="$RUNNER_TEMP/anyway-android-user"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$tools/avdmanager" create avd --force --name anyway-ci --package "$image" --path "$ANDROID_AVD_HOME/anyway-ci.avd"
"$sdk/emulator/emulator" -avd anyway-ci -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader -memory 2048 -cores 2 -no-metrics >"$RUNNER_TEMP/anyway-emulator.log" 2>&1 &
pid=$!
cleanup() {
  result=$?
  if [ "$result" -ne 0 ]; then adb logcat -d -t 250 || true; tail -100 "$RUNNER_TEMP/anyway-emulator.log"; fi
  adb emu kill >/dev/null 2>&1 || kill "$pid" 2>/dev/null || true
}
trap cleanup EXIT
for _ in $(seq 1 85); do
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" = 1 ]; then break; fi
  kill -0 "$pid"; sleep 3
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1
adb shell input keyevent 82
adb shell wm dismiss-keyguard
adb shell settings put global hide_error_dialogs 1
adb shell settings put global show_first_crash_dialog 0
adb shell wm size 1080x1920
adb shell wm density 320
adb install "$apk"
adb shell am start -W -n "$package/.MainActivity" | grep -F 'Status: ok'
sleep 8
adb shell dumpsys activity activities | grep -E 'ResumedActivity|topResumedActivity' || true
ui() {
  for attempt in 1 2 3; do
    adb shell uiautomator dump /sdcard/window.xml >/dev/null
    adb pull /sdcard/window.xml "$RUNNER_TEMP/anyway-ui.xml" >/dev/null
    if ! grep -q "Pixel Launcher isn't responding" "$RUNNER_TEMP/anyway-ui.xml"; then return; fi
    # Disposable emulator launcher ANR, unrelated to the tested app. Resume foreground safely.
    coords="$(python3 - "$RUNNER_TEMP/anyway-ui.xml" <<'PY'
import sys,xml.etree.ElementTree as E,re
for n in E.parse(sys.argv[1]).iter("node"):
    if n.get("resource-id")=="android:id/aerr_close":
        x,y,a,b=map(int,re.findall(r"\d+",n.get("bounds")));print((x+a)//2,(y+b)//2);break
PY
)"
    test -n "$coords"; adb shell input tap $coords
    adb shell am start -W -n "$package/.MainActivity"
    sleep 3
  done
}
click() {
  ui
  coords="$(python3 - "$RUNNER_TEMP/anyway-ui.xml" "$1" <<'PY'
import sys, xml.etree.ElementTree as E, re
for n in E.parse(sys.argv[1]).iter("node"):
    if n.get("resource-id","").endswith(":"+"id/"+{"Document title":"document_title","Code or text":"code_or_text"}.get(sys.argv[2],"__not_a_field__")) or (n.get("text") or "").casefold()==sys.argv[2].casefold() or n.get("content-desc")==sys.argv[2] or n.get("text","").startswith(sys.argv[2]+" · "):
        x,y,a,b=map(int,re.findall(r"\d+",n.get("bounds")))
        if a>x and b>y:
            print((x+a)//2,(y+b)//2);break
else:
    print(open(sys.argv[1]).read(),file=sys.stderr)
    raise SystemExit("Missing UI label: "+sys.argv[2])
PY
)"
  adb shell input tap $coords; sleep .5
}
has() { ui; python3 - "$RUNNER_TEMP/anyway-ui.xml" "$1" <<'PY'
import sys,xml.etree.ElementTree as E
assert any(n.get("text")==sys.argv[2] for n in E.parse(sys.argv[1]).iter("node")),sys.argv[2]
PY
}
click "Document title"
adb shell input text Example
click "Code or text"
adb shell input text 'const%sanswer=42'
click Save
has "Saved locally"
adb shell am force-stop "$package"
adb shell am start -W -n "$package/.MainActivity"
sleep 3
click Open
click Example
has "const answer=42"
has "Opened local document"
adb shell am force-stop "$package"
adb install "$testapk"
adb shell am instrument -w "$package.test/$package.WidgetSmoke" | tee "$RUNNER_TEMP/anyway-widget-test.txt"
grep -Fx WIDGET_HOST_SMOKE_OK "$RUNNER_TEMP/anyway-widget-test.txt"
adb shell am force-stop "$package"
adb shell am start -W -n "$package/.MainActivity"
sleep 3
click Open
click Example
has "const answer=42"
echo 'APK editor save/restart/open and real widget host PendingIntent guarded discard verified.'

# The separate test APK only simulates the intent contract. Never publish it.
click "Local AI"
click "Local AI prompt"
adb shell input text Explain
click "Open local model"
has "Local model not installed"
click OK
adb install "$fixture"
click "Local AI"
click "Local AI prompt"
adb shell input text Explain
click "Open local model"
has "TEST FIXTURE ONLY · no model inference"
has "Explain"
click "Return fixture answer"
has "Review local AI answer"
has "Fixture response only"
click "Close"
has "const answer=42"
click "Local AI"
click "Local AI prompt"
adb shell input text Explain
click "Open local model"
has "Explain"
click "Return fixture answer"
click "Append to scratch"
has "Answer appended · Save to keep it"
adb shell am force-stop "$package"
adb shell am start -W -n "$package/.MainActivity"
sleep 3
click Open
click Example
has "const answer=42"
echo 'Local AI missing-runtime path, explicit prompt, fixture response review/append, and no automatic save verified; no actual inference.'

# Exact real runtime integration. Only disposable CI emulator gets an injected verified model file.
realapk="$(realpath "$4")"; model="$(realpath "$5")"
adb uninstall dev.substrate.localmodel.preview
adb install "$realapk"
adb shell 'run-as dev.substrate.localmodel.preview mkdir -p files'
adb shell -T "run-as dev.substrate.localmodel.preview sh -c 'cat > files/qwen.gguf'" < "$model"
click "Local AI"
click "Local AI prompt"
adb shell input text 'What%sis%s2+2?%sReply%swith%sonly%sthe%snumber.'
click "Open local model"
has "What is 2+2? Reply with only the number."
if adb shell dumpsys input_method | grep -Fq "mInputShown=true"; then adb shell input keyevent 4; fi
click "Generate on this device"
for attempt in $(seq 1 60); do
  sleep 3
  ui
  if grep -q "Generated locally; review before returning." "$RUNNER_TEMP/anyway-ui.xml"; then break; fi
  if grep -q "Failed:" "$RUNNER_TEMP/anyway-ui.xml"; then cat "$RUNNER_TEMP/anyway-ui.xml"; exit 1; fi
done
has "Generated locally; review before returning."
adb shell input swipe 540 1600 540 450 400
ui
python3 - "$RUNNER_TEMP/anyway-ui.xml" <<'PY'
import sys,xml.etree.ElementTree as E,re
nodes=list(E.parse(sys.argv[1]).iter("node"))
answers=[n.get("text","") for n in nodes if n.get("resource-id","").endswith("/answer")]
assert any(re.search(r"\b4\b",a) for a in answers),answers
PY
click "Return answer to requesting app"
has "Review local AI answer"
click "Append to scratch"
has "Answer appended · Save to keep it"
adb shell am force-stop "$package"
adb shell am start -W -n "$package/.MainActivity"
sleep 3
click Open
click Example
has "const answer=42"
echo 'REAL_LOCAL_MODEL_BRIDGE_OK: genuine pinned Qwen inference, user-approved return and append; no auto-save.'
