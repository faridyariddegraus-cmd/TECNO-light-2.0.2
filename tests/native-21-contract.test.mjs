import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const ctl = read('ios/TecnoLight/AssistantController.swift');
const engine = read('ios/TecnoLight/AppleModelEngine.swift');
const memory = read('ios/TecnoLight/NativeMemoryStore.swift');
const ui = read('ios/TecnoLight/ContentView.swift');
const voice = read('ios/TecnoLight/VoiceServices.swift');

// Structural regression checks only, not Swift execution or device validation.
test('native local memory requires user opt-in, bounded excerpts, and OS file protection', () => {
  assert.match(ctl, /bool\(forKey: "tecno.memory.enabled"\)/);
  assert.match(ctl, /private func remember\([\s\S]*?guard rememberConversations else \{ return \}/);
  assert.match(memory, /maximumEntries = 12/);
  assert.match(memory, /retention: TimeInterval = 7 \* 24 \* 60 \* 60/);
  assert.match(memory, /user.prefix\(240\)/);
  assert.match(memory, /answer.prefix\(360\)/);
  assert.match(memory, /options: \[.atomic, .completeFileProtection\]/);
  assert.match(memory, /values.isExcludedFromBackup = true/);
  assert.doesNotMatch(memory, /URLSession|recording|AVAudio/);
});
test('native memory controls support deletion and keep profile context separate', () => {
  assert.match(ui, /Toggle\("Guardar contexto de conversa"/);
  assert.match(ui, /Button\("Excluir trecho"/);
  assert.match(ui, /Button\("Apagar memória gravada"/);
  assert.match(ctl, /memory.clear\(\)/);
  assert.match(engine, /entries.filter \{ \$0.agent == profile.rawValue \}/);
  assert.match(ctl, /UserDefaults.standard.set\(false, forKey: "tecno.memory.enabled"\)[\s\S]*?clearMemory\(\)/);
  assert.match(ctl, /func removeMemory\(_ id: UUID\)/);
});
test('clock and date bypass unavailable model without declaring AI test passed', () => {
  const submit = ctl.slice(ctl.indexOf('func submit('), ctl.indexOf('func testModel('));
  const local = submit.indexOf('if let local = localResponse(text)');
  assert.ok(local >= 0 && local < submit.indexOf('guard modelStatus.available'));
  assert.match(submit, /Ferramenta local · sem IA generativa/);
  assert.doesNotMatch(submit, /modelTestPassed = true/);
  assert.match(ctl, /formatter.string\(from: Date\(\)\)/);
  assert.match(ctl, /\["parar", "pare", "encerre a conversa", "parar conversa"\]/);
  assert.match(ui, /Text\(assistant.responseSource\)/);
});
test('ORIÓN reflects actual installed voice quality and does not claim neural model', () => {
  assert.match(voice, /case \.premium: quality = "premium"/);
  assert.match(voice, /case \.enhanced: quality = "aprimorada"/);
  assert.match(voice, /Voz do sistema; ouça a amostra/);
});
