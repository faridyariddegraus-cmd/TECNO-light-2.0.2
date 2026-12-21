"""Static contract checks only; do not treat these as Android runtime tests."""
from pathlib import Path
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parent
a = "{http://schemas.android.com/apk/res/android}"
manifest = ET.parse(root / "app/src/main/AndroidManifest.xml").getroot()
permissions = {p.attrib[a + "name"] for p in manifest.findall("uses-permission")}
assert permissions == {"android.permission.RECORD_AUDIO"}, permissions
assert manifest.find("application").attrib[a + "allowBackup"] == "false"
assert not manifest.findall(".//service")
print("PASS manifest: microphone only, no network permission/background service/backup")

activity = (root / "app/src/main/java/br/tecno/light/android/MainActivity.kt").read_text()
assert "createOnDeviceSpeechRecognizer" in activity
assert "SpeechRecognizer.createSpeechRecognizer(" not in activity
assert "isOnDeviceRecognitionAvailable" in activity
assert "checkSelfPermission(Manifest.permission.RECORD_AUDIO)" in activity
assert "requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO)" in activity
assert "onPause()" in activity and 'cancelConversation("Pausado' in activity
assert "old?.destroy()" in activity and "speech?.shutdown()" in activity
assert "!it.isNetworkConnectionRequired" in activity
assert "activeUtterance" in activity and "sessionId" in activity
assert "IA generativa ainda indisponível" in activity
print("PASS static source markers: on-device STT, permission, lifecycle cleanup, local TTS filter, honest N0")
ET.parse(root / "app/src/main/res/values/styles.xml")
print("PASS Android manifest/style XML parse")
print("3 static checks; no Kotlin compilation, APK, or on-device verification")
