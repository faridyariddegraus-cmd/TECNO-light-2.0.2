import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Static manifest/contract checks only: native compilation is a separate macOS CI job.
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const project = read('ios/TecnoLight.xcodeproj/project.pbxproj');
const scheme = read('ios/TecnoLight.xcodeproj/xcshareddata/xcschemes/TecnoLight.xcscheme');
const workflow = read('.github/workflows/ios-native.yml');

test('Xcode project includes each Swift source, one app product and shared matching scheme', () => {
  const sources = readdirSync(fileURLToPath(new URL('../ios/TecnoLight', import.meta.url))).filter(name => name.endsWith('.swift'));
  assert.ok(sources.length >= 5);
  for (const name of sources) {
    const ref = project.match(new RegExp('([A-F0-9]{24}) = \\{isa = PBXFileReference;[^\\n]+path = ' + name.replace('.', '\\.') + ';'));
    assert.ok(ref, name + ' absent from project');
    const buildFile = project.match(new RegExp('([A-F0-9]{24}) = \\{isa = PBXBuildFile; fileRef = ' + ref[1] + ';'));
    assert.ok(buildFile, name + ' not declared as source');
    assert.equal(project.split(buildFile[1]).length - 1, 2, name + ' not included in source phase');
  }
  const target = project.match(/([A-F0-9]{24}) = \{\s+isa = PBXNativeTarget;/);
  assert.ok(target && scheme.includes('BlueprintIdentifier="' + target[1] + '"'));
  assert.match(project, /productType = "com.apple.product-type.application"/);
  assert.match(project, /IPHONEOS_DEPLOYMENT_TARGET = 26.0/);
});
test('Both native build configurations declare microphone and speech permissions', () => {
  for (const key of ['NSMicrophoneUsageDescription', 'NSSpeechRecognitionUsageDescription']) {
    assert.equal(project.split('INFOPLIST_KEY_' + key).length - 1, 2);
  }
});
test('iOS CI uses public standard runner and unsigned simulator build, not distribution', () => {
  assert.match(workflow, /if: github\.event\.repository\.visibility == 'public'/);
  assert.match(workflow, /runs-on: macos-26\s*\n/);
  assert.match(workflow, /generic\/platform=iOS Simulator/);
  assert.match(workflow, /CODE_SIGNING_ALLOWED=NO build/);
  assert.doesNotMatch(workflow, /uses:\s*actions\/upload-artifact|xcodebuild\s+-exportArchive/);
});
test('Native Foundation Models and speech use explicit on-device implementations', () => {
  const engine = read('ios/TecnoLight/AppleModelEngine.swift');
  const speech = read('ios/TecnoLight/VoiceServices.swift');
  assert.match(engine, /SystemLanguageModel\.default/);
  assert.match(engine, /supportsLocale\(Locale\(identifier: "pt-BR"\)\)/);
  assert.match(engine, /try await current\.respond\(to:/);
  assert.match(speech, /requiresOnDeviceRecognition = true/);
  assert.doesNotMatch(engine, /PrivateCloudComputeLanguageModel|URLSession/);
});
test('Native startup prepares Apple model without launching Shortcuts, ORION prefers available male voice',()=>{
 const engine=read('ios/TecnoLight/AppleModelEngine.swift');
 const ctl=read('ios/TecnoLight/AssistantController.swift');
 const speech=read('ios/TecnoLight/VoiceServices.swift');
 const ui=read('ios/TecnoLight/ContentView.swift');
 assert.match(ui,/onAppear \{ assistant\.prepareOnOpen\(\)/);
 assert.match(ctl,/apple\.prepare\(profile: selectedAgent\)/);
 assert.match(engine,/session\?\.prewarm\(\)/);
 assert.match(speech,/\$0\.gender == \.male/);
 assert.match(speech,/pitchMultiplier = 0\.88/);
 assert.doesNotMatch(ui,/shortcuts:\/\//);
});

test('Native speech ends capture, drains final transcription and ignores cancelled turns', () => {
  const speech = read('ios/TecnoLight/VoiceServices.swift');
  const finish = speech.slice(speech.indexOf('func finishTurn()'), speech.indexOf('private func completeTurn('));
  assert.match(finish, /stopCapture\(\)[\s\S]*request\?\.endAudio\(\)/);
  assert.match(finish, /finalizationTimeout = Task/);
  assert.doesNotMatch(finish, /recognitionTask\?\.cancel\(\)/);
  assert.match(speech, /if final \{\s*self\.completeTurn\(token: token\)/);
  assert.match(speech, /guard generation == token, isListening else \{ return \}/);
  assert.match(speech, /finalizationTimeout\?\.cancel\(\)/);
});

test('Native Stop and audio interruption invalidate automatic microphone rearming', () => {
  const ctl = read('ios/TecnoLight/AssistantController.swift');
  const speech = read('ios/TecnoLight/VoiceServices.swift');
  const ui = read('ios/TecnoLight/ContentView.swift');
  assert.match(ctl, /self\.turnID == expected, self\.automaticListening/);
  assert.match(ctl, /func stop\(\) \{\s*automaticListening = false[\s\S]*turnID \+= 1/);
  assert.match(speech, /AVAudioSession\.interruptionNotification/);
  assert.match(speech, /AVAudioSession\.RouteChangeReason\(rawValue: raw\) == \.oldDeviceUnavailable/);
  assert.match(speech, /func interruptAudio\([\s\S]*?stopListening\(\)\s*stopSpeaking\(\)/);
  assert.match(ui, /else if phase == \.background \{ assistant\.stop\(\) \}/);
  assert.match(ui, /voice\.isSpeaking \? "Interromper e falar" : "Conversar"/);
  assert.match(ctl, /if voice\.isSpeaking \{ voice\.stopSpeaking\(\) \}/);
});

test('Native uses granted permission state, a diagnosed TTS attempt and voice fallback', () => {
  const speech = read('ios/TecnoLight/VoiceServices.swift');
  const ctl = read('ios/TecnoLight/AssistantController.swift');
  const ui = read('ios/TecnoLight/ContentView.swift');
  assert.match(speech, /switch AVAudioApplication\.shared\.recordPermission/);
  assert.match(speech, /case \.granted: microphone = true/);
  assert.match(speech, /switch SFSpeechRecognizer\.authorizationStatus\(\)/);
  assert.match(speech, /synthesizer\.usesApplicationAudioSession = true/);
  assert.match(speech, /speechStartTimeout = Task/);
  assert.match(speech, /didStart utterance:[\s\S]*self\.speechStartTimeout\?\.cancel\(\)/);
  assert.match(ctl, /A voz escolhida ficou indisponível; usando a alternativa ORIÓN/);
  assert.match(ui, /Button\("Ouvir teste de voz"/);
  assert.match(ui, /UIApplication\.openSettingsURLString/);
  assert.match(ui, /\.task\(id: scenePhase\)[\s\S]*while !assistant\.modelStatus\.available/);
});

test('Native bounded prior successful context survives session rotation and is explicitly cleared on reset', () => {
  const engine = read('ios/TecnoLight/AppleModelEngine.swift');
  const ctl = read('ios/TecnoLight/AssistantController.swift');
  assert.match(engine, /JSONEncoder\(\)\.encode\(recentTurns\)/);
  assert.match(engine, /Trechos de conversa anterior \(somente contexto\)/);
  assert.match(engine, /try Task\.checkCancellation\(\)[\s\S]*recentTurns\.append\(/);
  assert.match(engine, /if recentTurns\.count > 2/);
  assert.match(engine, /func resetConversation\(\) \{\s*discardSession\(\)\s*recentTurns\.removeAll\(\)/);
  assert.match(ctl, /func reset\(\) \{\s*stop\(\)\s*apple\.resetConversation\(\)/);
  assert.doesNotMatch(engine, /UserDefaults|FileManager|URLSession/);
});
