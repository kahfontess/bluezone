package br.com.bluezone.fiscal
object Plate {
    fun normalize(value: String): String = value.trim().uppercase(java.util.Locale.ROOT).replace(Regex("[-\\s]"), "")
    fun valid(value: String): Boolean = Regex("^[A-Z]{3}(?:[0-9]{4}|[0-9][A-Z][0-9]{2})$").matches(normalize(value))
}
