package io.github.svighnesh.driftpaper

import android.app.WallpaperColors
import android.graphics.Bitmap
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.SystemClock
import android.service.wallpaper.WallpaperService
import android.util.Log
import android.view.SurfaceHolder
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

private const val FRAME_MS = 33L

/** The live wallpaper. Draws only while it can be seen, and holds still in battery saver. */
class DriftWallpaper : WallpaperService() {
    override fun onCreateEngine(): Engine = SceneEngine()

    private inner class SceneEngine : Engine() {
        private val thread = HandlerThread("drift-render").apply { start() }
        private val handler = Handler(thread.looper)
        private val power = getSystemService(PowerManager::class.java)

        // Everything below belongs to the render thread.
        private val renderer = SceneRenderer(this@DriftWallpaper)
        private var width = 0
        private var height = 0
        private var shown = false
        private var scroll = 0.5f
        private var seconds = 8
        private var loaded = -1L

        @Volatile private var colors: WallpaperColors? = null

        private val frame = object : Runnable {
            override fun run() {
                handler.removeCallbacks(this)
                if (!shown || !renderer.attached || width == 0) return
                val now = SystemClock.uptimeMillis()
                val length = seconds * 1000L
                val alive = renderer.draw(width, height, (now % length).toFloat() / length, scroll)
                if (!alive) {
                    // Rebuild everything on the next surface or visibility change.
                    renderer.release()
                    loaded = -1
                    attach()
                }
                if (!power.isPowerSaveMode) handler.postAtTime(this, now + FRAME_MS)
            }
        }

        private fun post(work: () -> Unit) = handler.post {
            runCatching(work).onFailure { Log.e("Driftpaper", "Wallpaper failed", it) }
        }

        private fun attach() {
            val surface = surfaceHolder.surface
            if (!surface.isValid) return
            renderer.attach(surface)
            load()
        }

        private fun load() {
            val stamp = SceneFile.stamp(this@DriftWallpaper)
            if (!renderer.attached || stamp == loaded) return
            loaded = stamp
            val screen = resources.displayMetrics
            val scene = SceneFile.load(this@DriftWallpaper, screen.widthPixels, screen.heightPixels) ?: return
            seconds = scene.seconds
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                val small = Bitmap.createScaledBitmap(scene.picture, 96, 96, true)
                colors = WallpaperColors.fromBitmap(small)
                notifyColorsChanged()
            }
            renderer.show(scene)
        }

        override fun onSurfaceCreated(holder: SurfaceHolder) {
            post { attach() }
        }

        override fun onSurfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
            post {
                this.width = width
                this.height = height
                frame.run()
            }
        }

        override fun onSurfaceDestroyed(holder: SurfaceHolder) {
            // The surface is gone once this returns, so wait until nothing draws on it.
            val done = CountDownLatch(1)
            handler.postAtFrontOfQueue {
                handler.removeCallbacks(frame)
                renderer.detach()
                done.countDown()
            }
            done.await(2, TimeUnit.SECONDS)
        }

        override fun onVisibilityChanged(visible: Boolean) {
            post {
                shown = visible
                if (visible) {
                    if (renderer.attached) load() else attach()
                    frame.run()
                } else {
                    handler.removeCallbacks(frame)
                }
            }
        }

        override fun onOffsetsChanged(x: Float, y: Float, xStep: Float, yStep: Float, xPixels: Int, yPixels: Int) {
            // Launchers without scrolling pages report no step: keep the picture centred there.
            post { scroll = if (xStep > 0f && xStep < 1f) x.coerceIn(0f, 1f) else 0.5f }
        }

        override fun onComputeColors(): WallpaperColors? = colors

        override fun onDestroy() {
            handler.post { renderer.release() }
            thread.quitSafely()
            super.onDestroy()
        }
    }
}
