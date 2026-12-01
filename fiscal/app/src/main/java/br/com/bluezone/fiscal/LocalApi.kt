package br.com.bluezone.fiscal

import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.io.ByteArrayOutputStream

class LocalApi(private val base: String = "http://10.0.2.2:18092") {
    private var token: String? = null
    init {
        val url = URL(base)
        require(url.protocol == "http" && url.host in listOf("localhost", "127.0.0.1", "10.0.2.2", "[::1]") && url.query == null && url.ref == null && (url.path.isEmpty() || url.path == "/"))
    }
    fun request(method: String, path: String, body: JSONObject? = null): JSONObject {
        val connection = URL(base + path).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 10000
            connection.readTimeout = 15000
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Content-Type", "application/json")
            token?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) {
                connection.doOutput = true
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status = connection.responseCode
            val stream = if (status < 400) connection.inputStream else connection.errorStream
            val bytes = stream?.use { input ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val size = input.read(buffer)
                    if (size < 0) break
                    require(output.size() + size <= 1024 * 1024) { "Resposta local excessiva." }
                    output.write(buffer, 0, size)
                }
                output.toByteArray()
            } ?: byteArrayOf()
            val data = JSONObject(String(bytes, Charsets.UTF_8))
            if (status >= 400) throw IllegalStateException(data.optString("error", "Falha na operação local."))
            return data
        } finally { connection.disconnect() }
    }
    fun signIn() {
        val data = request("POST", "/api/sessions", JSONObject().put("role", "fiscal"))
        require(data.optString("environment") == "local-test" && data.optString("role") == "fiscal") { "Use a API local de testes." }
        token = data.getString("token")
    }
    fun inspect(plate: String): JSONObject = request("GET", "/api/inspection?plate=" + Plate.normalize(plate))
}
