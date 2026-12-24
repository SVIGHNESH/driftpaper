package io.github.svighnesh.driftpaper

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer

const val MAX_LAYERS = 8

/** The project the wallpaper shows, kept in the app's private storage. */
object SceneFile {
    private fun file(context: Context) = File(context.filesDir, "wallpaper.drift")

    /** Changes whenever a new project was put in place. */
    fun stamp(context: Context): Long = file(context).lastModified()

    fun replace(context: Context, from: File) {
        // Renaming is atomic, so the service never reads half a project.
        val next = File(context.filesDir, "wallpaper.next")
        from.copyTo(next, overwrite = true)
        check(next.renameTo(file(context))) { "Could not store the wallpaper" }
        from.delete()
    }

    fun load(context: Context, screenWidth: Int, screenHeight: Int): Scene? =
        file(context).takeIf { it.exists() }?.let { Scene.parse(it.readText(), screenWidth, screenHeight) }
}

/** The `render` part of a project file, ready to hand to the shader. */
class Scene private constructor(
    val picture: Bitmap,
    val maskWidth: Int,
    val maskHeight: Int,
    /** Two RGBA images, one mask per channel. */
    val masks: List<ByteBuffer>,
    val count: Int,
    val kind: IntArray,
    val dir: FloatArray,
    val motion: FloatArray,
    val extra: FloatArray,
    val span: FloatArray,
    val seconds: Int,
) {
    companion object {
        fun parse(text: String, screenWidth: Int, screenHeight: Int): Scene {
            val json = JSONObject(text)
            val render = json.getJSONObject("render")
            val motions = render.getJSONArray("motions")
            val count = minOf(motions.length(), MAX_LAYERS)

            val sources = List(count) { decode(render.getJSONArray("masks").getString(it)) }
            val width = sources.firstOrNull()?.width ?: 1
            val height = sources.firstOrNull()?.height ?: 1
            val packed = List(2) { ByteArray(if (it * 4 < count) width * height * 4 else 4) }
            val pixels = IntArray(width * height)
            sources.forEachIndexed { layer, mask ->
                mask.getPixels(pixels, 0, width, 0, 0, width, height)
                val into = packed[layer / 4]
                for (i in pixels.indices) into[i * 4 + layer % 4] = pixels[i].toByte()
                mask.recycle()
            }

            val floats = { name: String, size: Int ->
                FloatArray(count * size) { motions.getJSONObject(it / size).getJSONArray(name).float(it % size) }
            }
            return Scene(
                picture = decode(json.getString("picture"), screenWidth, screenHeight),
                maskWidth = width,
                maskHeight = height,
                masks = packed.map { ByteBuffer.allocateDirect(it.size).put(it).apply { rewind() } },
                count = count,
                kind = IntArray(count) { motions.getJSONObject(it).getInt("kind") },
                dir = floats("dir", 2),
                motion = floats("motion", 4),
                extra = floats("extra", 4),
                span = floats("span", 2),
                seconds = json.getInt("seconds").coerceIn(2, 30),
            )
        }

        private fun JSONArray.float(i: Int) = getDouble(i).toFloat()

        /** Decodes a data URL, at reduced size when it is far larger than needed. */
        private fun decode(url: String, neededWidth: Int = Int.MAX_VALUE, neededHeight: Int = Int.MAX_VALUE): Bitmap {
            val bytes = Base64.decode(url.substring(url.indexOf(',') + 1), Base64.DEFAULT)
            val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            var sample = 1
            while (options.outWidth / (sample * 2) >= neededWidth && options.outHeight / (sample * 2) >= neededHeight) sample *= 2
            val real = BitmapFactory.Options().apply {
                inSampleSize = sample
                inScaled = false
                inPreferredConfig = Bitmap.Config.ARGB_8888
            }
            return requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size, real)) { "Unreadable picture" }
        }
    }
}
