package br.tecno.light.android

import java.math.BigDecimal
import java.math.MathContext
import java.text.Normalizer
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** N0 only: deterministic functions, never an imitation of a generative model. */
object LocalTools {
    private val locale = Locale.forLanguageTag("pt-BR")
    private val arithmetic = Regex("^(?:quanto e |calcule )?(-?\\d{1,12}(?:[,.]\\d{1,6})?)\\s*([+*/x-])\\s*(-?\\d{1,12}(?:[,.]\\d{1,6})?)\\??$")
    private fun normalize(s: String): String =
        Normalizer.normalize(s.trim().lowercase(locale), Normalizer.Form.NFD)
            .replace(Regex("\\p{M}+"), "").replace(Regex("\\s+"), " ")
            .removePrefix("tecno, ").removePrefix("tecno ")

    fun isStop(input: String): Boolean = normalize(input).trimEnd('.', '!', '?') in
        setOf("pare", "parar", "encerrar conversa", "encerre a conversa")

    fun respond(input: String, now: ZonedDateTime = ZonedDateTime.now()): String {
        val command = normalize(input)
        if (command.isBlank()) return "Digite ou diga um comando."
        if (command.trimEnd('?', '.', '!') in setOf("que horas sao", "qual a hora", "hora", "/hora")) {
            return "Agora são ${now.format(DateTimeFormatter.ofPattern("HH:mm", locale))}."
        }
        if (command.trimEnd('?', '.', '!') in setOf("que dia e hoje", "qual a data", "data", "/data")) {
            return "Hoje é ${now.format(DateTimeFormatter.ofPattern("EEEE, d 'de' MMMM 'de' yyyy", locale))}."
        }
        arithmetic.matchEntire(command)?.let { match ->
            val (first, operator, second) = match.destructured
            val a = BigDecimal(first.replace(',', '.'))
            val b = BigDecimal(second.replace(',', '.'))
            val value = try {
                when (operator) {
                    "+" -> a.add(b)
                    "-" -> a.subtract(b)
                    "x", "*" -> a.multiply(b)
                    "/" -> a.divide(b, MathContext.DECIMAL64)
                    else -> error("Operador não suportado")
                }
            } catch (_: ArithmeticException) { return "Não é possível dividir por zero." }
            return "O resultado é ${value.stripTrailingZeros().toPlainString().replace('.', ',')}."
        }
        if (isStop(input)) return "Conversa encerrada."
        if (command in setOf("ajuda", "/ajuda", "o que voce faz")) {
            return "Posso informar a hora e a data e calcular operações simples. A inteligência generativa ainda não está disponível nesta versão Android."
        }
        return "A inteligência generativa ainda não está disponível nesta versão Android. Por enquanto, posso informar a hora, a data e calcular operações simples."
    }
}
