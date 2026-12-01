package br.com.bluezone.fiscal

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Bundle
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val api = LocalApi()
    private val worker = Executors.newSingleThreadExecutor()
    private val photos = mutableListOf<ByteArray>()
    private val controls = mutableListOf<View>()
    private lateinit var content: LinearLayout
    private lateinit var plate: EditText
    private lateinit var note: EditText
    private lateinit var status: TextView
    private lateinit var photoStatus: TextView
    private lateinit var gallery: LinearLayout
    private lateinit var start: Button
    private var signedIn = false
    private var busy = false
    private var submission = UUID.randomUUID().toString()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val scroll = ScrollView(this)
        content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(28, 40, 28, 40) }
        scroll.addView(content); setContentView(scroll)
        scroll.setOnApplyWindowInsetsListener { view, insets ->
            @Suppress("DEPRECATION")
            view.setPadding(0, insets.systemWindowInsetTop, 0, insets.systemWindowInsetBottom)
            insets
        }
        text("BlueZone", 34).setTextColor(Color.rgb(23, 77, 155))
        text("Módulo fiscal · teste local", 22)
        text("Use placas e imagens fictícias. Nenhuma multa, notificação ou fiscalização real é emitida.", 16)
        start = button("Iniciar sessão fiscal de teste") { work({ api.signIn() }) { signedIn = true; start.visibility = View.GONE; status.text = "Sessão local iniciada." } }
        plate = field("Placa fictícia · ABC1234 ou ABC1D23", 9)
        button("Consultar placa") { inspect() }
        status = text("Aguardando consulta local.", 18)
        text("Registro de ocorrência de teste", 22)
        note = field("Descrição fictícia · 5 a 1000 caracteres", 1000).apply { minLines = 2 }
        photoStatus = text("Imagens: 0 de 4", 16)
        gallery = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        content.addView(gallery)
        button("Capturar próxima imagem de teste") { capture() }
        button("Remover última imagem") { if (photos.isNotEmpty()) photos.removeAt(photos.lastIndex); updatePhotos() }
        button("Registrar ocorrência local") { submit() }
        button("Novo registro de teste") { photos.clear(); note.text.clear(); submission = UUID.randomUUID().toString(); updatePhotos(); status.text = "Novo registro local. Consulte a placa novamente." }
        text("A câmera externa fornece miniaturas para este protótipo. Mapas, localização, Firebase e pagamentos não estão conectados.", 14)
    }
    private fun text(value: String, size: Int): TextView = TextView(this).also {
        it.text = value; it.textSize = size.toFloat(); it.setPadding(0, 12, 0, 12); content.addView(it)
    }
    private fun field(label: String, maximum: Int): EditText = EditText(this).also {
        it.hint = label; it.contentDescription = label; it.setSingleLine(maximum < 100)
        it.filters = arrayOf(android.text.InputFilter.LengthFilter(maximum)); content.addView(it); controls.add(it)
    }
    private fun button(label: String, action: () -> Unit): Button = Button(this).also {
        it.text = label; it.isAllCaps = false; it.setOnClickListener { if (!busy) action() }; content.addView(it); controls.add(it)
    }
    private fun <T> work(action: () -> T, done: (T) -> Unit) {
        if (busy) return
        busy = true; controls.forEach { it.isEnabled = false }
        worker.execute {
            val result = runCatching(action)
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                busy = false; controls.forEach { it.isEnabled = true }
                result.fold({ value ->
                    runCatching { done(value) }.onFailure { status.text = "A resposta da API local é inválida. Tente novamente." }
                }, { error -> status.text = error.message ?: "Não foi possível conectar à API local. Tente novamente." })
            }
        }
    }
    private fun requireSession(): Boolean {
        if (!signedIn) status.text = "Inicie a sessão local antes de continuar."
        return signedIn
    }
    private fun validatedPlate(): String? {
        val value = plate.text.toString()
        if (!Plate.valid(value)) { plate.error = "Use ABC1234 ou ABC1D23."; return null }
        return Plate.normalize(value)
    }
    private fun inspect() {
        // Clear the previous result before validation or any network request.
        status.text = "Sem resultado atual."
        if (!requireSession()) return
        val value = validatedPlate() ?: return
        status.text = "Consultando $value…"
        work({ api.inspect(value) }) { data ->
            val description = when (data.getString("status")) {
                "active" -> "Ticket ativo no teste local"
                "expired" -> "Ticket local expirado"
                "cancelled" -> "Ticket local cancelado"
                else -> "Sem ticket no banco local"
            }
            status.text = "$value · $description\nEste resultado não determina a situação em vias públicas."
        }
    }
    @Suppress("DEPRECATION")
    private fun capture() {
        if (!requireSession()) return
        if (photos.size >= 4) { status.text = "As quatro imagens já foram adicionadas."; return }
        busy = true; controls.forEach { it.isEnabled = false }
        try { startActivityForResult(Intent(MediaStore.ACTION_IMAGE_CAPTURE), 701) }
        catch (_: Exception) {
            busy = false; controls.forEach { it.isEnabled = true }
            status.text = "Câmera indisponível. Nenhuma imagem foi adicionada."
        }
    }
    @Deprecated("Legacy camera result kept for a dependency-free local prototype")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != 701) return
        busy = false; controls.forEach { it.isEnabled = true }
        if (resultCode != RESULT_OK || photos.size >= 4) return
        @Suppress("DEPRECATION") val bitmap = data?.extras?.get("data") as? Bitmap
        if (bitmap == null) { status.text = "Captura cancelada ou imagem indisponível."; return }
        val output = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, 85, output)
        val bytes = output.toByteArray()
        if (bytes.isEmpty() || bytes.size > 1024 * 1024) { status.text = "A imagem deve ter até 1 MB."; return }
        photos.add(bytes); updatePhotos()
    }
    private fun updatePhotos() {
        photoStatus.text = "Imagens: ${photos.size} de 4"
        gallery.removeAllViews()
        photos.forEachIndexed { index, bytes ->
            gallery.addView(ImageView(this).apply {
                setImageBitmap(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
                contentDescription = "Imagem fictícia ${index + 1}"
                scaleType = ImageView.ScaleType.CENTER_CROP
                layoutParams = LinearLayout.LayoutParams(0, (100 * resources.displayMetrics.density).toInt(), 1f)
            })
        }
    }
    private fun submit() {
        if (!requireSession()) return
        val value = validatedPlate() ?: return
        val description = note.text.toString().trim()
        if (description.length < 5 || photos.size != 4) { status.text = "Preencha a descrição e capture quatro imagens fictícias, uma por vez."; return }
        val images = JSONArray()
        photos.forEach { images.put(JSONObject().put("base64", Base64.encodeToString(it, Base64.NO_WRAP))) }
        val body = JSONObject().put("plate", value).put("note", description).put("submissionId", submission).put("photos", images)
        status.text = "Gravando ocorrência e imagens…"
        work({ api.request("POST", "/api/incidents", body) }) { response ->
            val id = response.getJSONObject("incident").getString("id")
            status.text = "Registro local concluído com quatro imagens. Protocolo: $id\nNenhuma multa ou mensagem foi enviada."
        }
    }
    override fun onDestroy() { worker.shutdownNow(); super.onDestroy() }
}
