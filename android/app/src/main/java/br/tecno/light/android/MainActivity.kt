package br.tecno.light.android

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.*
import java.util.Locale

/** Android voice-first N0 prototype. Microphone and speech are foreground-only. */
class MainActivity : Activity() {
    private val locale = Locale.forLanguageTag("pt-BR")
    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var speech: TextToSpeech? = null
    private var voices = emptyList<Voice>()
    private var sessionId = 0L
    private var utteranceId = 0L
    private var activeUtterance: String? = null
    private var continuous = false
    private var foreground = false
    private var capturing = false
    private var pendingPermission = false
    private var speaking = false
    private lateinit var state: TextView
    private lateinit var input: EditText
    private lateinit var reply: TextView
    private lateinit var talk: Button
    private lateinit var stop: Button
    private lateinit var send: Button
    private lateinit var read: Button
    private lateinit var preview: Button
    private lateinit var picker: Spinner
    private lateinit var orb: TextView
    private lateinit var modelStatus: TextView
    private val cyan = Color.rgb(83, 225, 239)
    private val muted = Color.rgb(166, 194, 202)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildInterface()
        speech = TextToSpeech(this) { result ->
            main.post {
                if (isFinishing || isDestroyed) return@post
                if (result == TextToSpeech.SUCCESS) setupSpeech() else setState("Síntese indisponível. Use texto.")
            }
        }
        updateControls()
    }

    private fun dp(value: Int) = (resources.displayMetrics.density * value).toInt()
    private fun label(text: String, size: Float = 16f, color: Int = Color.WHITE) =
        TextView(this).apply { this.text = text; textSize = size; setTextColor(color) }
    private fun action(text: String, onClick: () -> Unit) = Button(this).apply {
        this.text = text; isAllCaps = false; setOnClickListener { onClick() }
        minHeight = dp(48)
    }

    private fun buildInterface() {
        val outer = ScrollView(this).apply { isFillViewport = true }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(20), dp(24), dp(20), dp(24))
            setBackgroundColor(Color.rgb(7, 17, 24))
        }
        if (Build.VERSION.SDK_INT >= 30) outer.setOnApplyWindowInsetsListener { _, insets ->
            val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            outer.setPadding(safe.left, safe.top, safe.right, safe.bottom)
            insets
        } else outer.fitsSystemWindows = true
        fun add(view: View, top: Int = 10) {
            root.addView(view, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(top) })
        }
        add(label("TECNO LIGHT", 27f, cyan).apply { typeface = Typeface.DEFAULT_BOLD }, 0)
        modelStatus = label("N0 · Utilidades locais\nIA generativa ainda indisponível no Android.", 14f, muted)
        add(modelStatus)
        orb = label("TECNO", 20f, cyan).apply {
            gravity = Gravity.CENTER; contentDescription = "Estado visual do assistente"
        }
        root.addView(orb, LinearLayout.LayoutParams(dp(158), dp(158)).apply { topMargin = dp(24) })
        state = label("Pronto", 16f, cyan).apply {
            gravity = Gravity.CENTER; accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        add(state)
        talk = action("Conversar por voz") { requestConversation() }; add(talk)
        stop = action("Interromper") { cancelConversation("Interrompido") }; add(stop, 2)
        input = EditText(this).apply {
            hint = "Diga ou digite um comando"; setTextColor(Color.WHITE); setHintTextColor(muted)
            minLines = 2; inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        add(input, 18)
        send = action("Enviar") { process(input.text.toString()) }; add(send)
        reply = label("", 19f).apply { setTextIsSelectable(true); accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        add(reply)
        read = action("Ouvir resposta") { speak(reply.text.toString()) }; add(read)
        add(label("Voz do aparelho", 14f, muted), 24)
        picker = Spinner(this).apply {
            onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
                override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
                override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                    if (position in voices.indices) {
                        getPreferences(MODE_PRIVATE).edit().putString("voice", voices[position].name).apply()
                        updateControls()
                    }
                }
            }
        }
        add(picker)
        preview = action("Ouvir amostra") { speak("Olá. Sou o TECNO LIGHT. Esta é uma amostra da voz selecionada.") }; add(preview)
        add(label("Escuta local depende do Android e dos idiomas instalados. Nenhuma gravação é guardada. Este protótipo não usa uma IA generativa nem acessa aplicativos externos.", 13f, muted), 18)
        outer.addView(root); setContentView(outer)
        setState("Pronto")
    }

    private fun setupSpeech() {
        val tts = speech ?: return
        voices = tts.voices.orEmpty().filter {
            it.locale.language == "pt" && !it.isNetworkConnectionRequired &&
                !(it.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) ?: false)
        }.sortedWith(compareByDescending<Voice> { it.locale.country == "BR" }
            .thenByDescending { Regex("(^|[-_ ])(male|masculino|masc)([-_ ]|$)", RegexOption.IGNORE_CASE).containsMatchIn(it.name) }
            .thenByDescending { it.quality })
        val adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item,
            voices.map { "${it.name} · ${it.locale.toLanguageTag()}" }.ifEmpty { listOf("Nenhuma voz portuguesa local") })
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        picker.adapter = adapter
        val saved = getPreferences(MODE_PRIVATE).getString("voice", null)
        val index = voices.indexOfFirst { it.name == saved }
        if (index >= 0) picker.setSelection(index)
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) = Unit
            override fun onDone(utteranceId: String?) = finishSpeech(utteranceId, false)
            override fun onError(utteranceId: String?) = finishSpeech(utteranceId, true)
        })
        updateControls()
    }

    private fun setState(message: String) {
        state.text = message
        val glow = when {
            capturing -> Color.rgb(29, 105, 120)
            speaking -> Color.rgb(25, 87, 113)
            else -> Color.rgb(12, 40, 51)
        }
        orb.background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(glow, Color.rgb(8, 22, 31))).apply {
            shape = GradientDrawable.OVAL; setStroke(dp(2), cyan)
        }
        updateControls()
    }

    private fun localRecognitionAvailable() = Build.VERSION.SDK_INT >= 31 &&
        runCatching { SpeechRecognizer.isOnDeviceRecognitionAvailable(this) }.getOrDefault(false)

    private fun updateControls() {
        if (!::talk.isInitialized) return
        val available = localRecognitionAvailable()
        val voiceReady = voices.isNotEmpty()
        talk.isEnabled = available && !continuous && !pendingPermission && !capturing && !speaking
        stop.isEnabled = continuous || capturing || speaking
        send.isEnabled = !continuous && !capturing && !speaking
        read.isEnabled = voiceReady && reply.text.isNotBlank() && !continuous && !capturing && !speaking
        preview.isEnabled = voiceReady && !continuous && !capturing && !speaking
        picker.isEnabled = voiceReady && !continuous && !capturing && !speaking
        if (!available) talk.text = "Escuta local indisponível · use texto" else talk.text = "Conversar por voz"
    }

    private fun requestConversation() {
        if (!foreground || !localRecognitionAvailable()) { setState("Reconhecimento local indisponível neste aparelho."); return }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingPermission = true; updateControls()
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 70); return
        }
        continuous = true; startListen()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 70) {
            pendingPermission = false
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                if (foreground) requestConversation() else setState("Microfone autorizado. Toque em Conversar para iniciar.")
            } else setState("Microfone não autorizado. Use texto ou toque em Conversar novamente.")
        }
    }

    private fun startListen() {
        if (!foreground || !continuous || speaking || capturing ||
            checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED ||
            !localRecognitionAvailable()) { cancelConversation("Escuta local não disponível."); return }
        val session = ++sessionId
        try {
            val current = SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
            recognizer = current
            current.setRecognitionListener(object : RecognitionListener {
                private fun valid() = session == sessionId && foreground && capturing
                override fun onReadyForSpeech(params: Bundle?) { if (valid()) setState("Ouvindo · microfone ativo") }
                override fun onBeginningOfSpeech() = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() { if (valid()) setState("Finalizando reconhecimento…") }
                override fun onError(error: Int) {
                    if (!valid()) return
                    cancelConversation("Escuta encerrada (código $error). Verifique o idioma local ou use texto.")
                }
                override fun onResults(results: Bundle?) {
                    if (!valid()) return
                    val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    releaseRecognition()
                    if (text.isBlank()) { cancelConversation("Nenhuma fala reconhecida."); return }
                    input.setText(text)
                    process(text)
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    if (valid()) partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()?.let(input::setText)
                }
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            capturing = true
            setState("Preparando microfone…")
            current.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            })
            main.postDelayed({
                if (session == sessionId && capturing) cancelConversation("Tempo de escuta atingido. Toque em Conversar.")
            }, 35000)
        } catch (_: Exception) { cancelConversation("Não foi possível abrir a escuta local.") }
    }

    private fun releaseRecognition() {
        ++sessionId; capturing = false
        val old = recognizer; recognizer = null
        runCatching { old?.cancel() }
        runCatching { old?.destroy() }
    }

    private fun process(text: String) {
        if (!foreground || text.isBlank()) return
        if (LocalTools.isStop(text)) { cancelConversation("Conversa encerrada."); return }
        val answer = LocalTools.respond(text)
        reply.text = answer
        if (!speak(answer)) {
            continuous = false
            setState("Resposta em texto. Nenhuma síntese local disponível.")
        }
    }

    private fun speak(text: String): Boolean {
        if (!foreground || text.isBlank() || capturing || speaking) return false
        val tts = speech ?: return false
        val selected = voices.getOrNull(picker.selectedItemPosition) ?: return false
        if (selected.isNetworkConnectionRequired || tts.setVoice(selected) != TextToSpeech.SUCCESS) return false
        val id = "tecno-${++utteranceId}"
        activeUtterance = id; speaking = true
        setState("Falando")
        val result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
        if (result != TextToSpeech.SUCCESS) {
            activeUtterance = null; speaking = false; continuous = false
            setState("Falha de voz. A resposta permanece disponível em texto.")
            return false
        }
        main.postDelayed({
            if (activeUtterance == id) cancelConversation("Síntese não confirmou conclusão. A resposta permanece em texto.")
        }, 30000)
        return true
    }

    private fun finishSpeech(id: String?, failed: Boolean) {
        main.post {
            if (id == null || id != activeUtterance) return@post
            activeUtterance = null; speaking = false
            if (failed) {
                continuous = false; setState("Falha de síntese. A resposta permanece em texto."); return@post
            }
            setState("Síntese concluída")
            if (continuous && foreground) {
                val epoch = sessionId
                main.postDelayed({ if (epoch == sessionId && continuous && foreground && !speaking && !capturing) startListen() }, 400)
            }
        }
    }

    private fun cancelConversation(message: String) {
        continuous = false
        releaseRecognition()
        activeUtterance = null; speaking = false
        runCatching { speech?.stop() }
        if (::state.isInitialized) setState(message)
    }

    override fun onResume() { super.onResume(); foreground = true; updateControls() }
    override fun onPause() {
        foreground = false; cancelConversation("Pausado · microfone desligado"); super.onPause()
    }
    override fun onDestroy() {
        foreground = false; cancelConversation("Encerrado")
        main.removeCallbacksAndMessages(null); speech?.shutdown(); speech = null
        super.onDestroy()
    }
}
