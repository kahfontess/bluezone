package br.com.bluezone.fiscal
import org.junit.Assert.*
import org.junit.Test
class PlateTest {
    @Test fun acceptsTraditionalAndMercosul() {
        assertTrue(Plate.valid(" abc-1234 "))
        assertTrue(Plate.valid("abc1d23"))
        assertEquals("ABC1234", Plate.normalize(" abc-1234 "))
    }
    @Test fun rejectsIncompleteOrForeignCharacters() {
        for (plate in listOf("", "ABC", "AB12345", "ABC@1234", "ÁBC1234")) assertFalse(Plate.valid(plate))
    }
}
