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
