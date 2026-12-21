package br.tecno.light.android

import java.time.ZonedDateTime
import org.junit.Assert.*
import org.junit.Test

class LocalToolsTest {
    private val now = ZonedDateTime.parse("2026-12-21T15:42:00-03:00")
    @Test fun timeAndDate() {
        assertEquals("Agora são 15:42.", LocalTools.respond("Que horas são?", now))
        assertTrue(LocalTools.respond("Que dia é hoje?", now).contains("21 de dezembro de 2026"))
    }
    @Test fun arithmetic() {
        assertEquals("O resultado é 5,5.", LocalTools.respond("quanto é 2,5 + 3", now))
        assertEquals("Não é possível dividir por zero.", LocalTools.respond("10/0", now))
    }
    @Test fun noFakeGenerativeOutput() {
        assertTrue(LocalTools.respond("Explique a relatividade", now).contains("ainda não está disponível"))
    }
    @Test fun emergencyCommandExplicit() {
        assertTrue(LocalTools.isStop("TECNO, pare!"))
        assertFalse(LocalTools.isStop("não pare"))
    }
}
