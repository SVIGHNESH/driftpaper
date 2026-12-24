package io.github.svighnesh.driftpaper

import android.content.Context
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES30.*
import android.opengl.GLUtils
import android.view.Surface
import java.nio.ByteBuffer
import kotlin.math.log2
import kotlin.math.max

/** Draws a scene with the editor's own shaders. Every call must come from one thread. */
class SceneRenderer(private val context: Context) {
    private var display: EGLDisplay = EGL14.EGL_NO_DISPLAY
    private var config: EGLConfig? = null
    private var eglContext: EGLContext = EGL14.EGL_NO_CONTEXT
    private var surface: EGLSurface = EGL14.EGL_NO_SURFACE

    private var program = 0
    private val textures = IntArray(3)
    private val locations = HashMap<String, Int>()
    private var scene: Scene? = null
    private var pictureWidth = 1
    private var pictureHeight = 1

    fun attach(target: Surface) {
        detach()
        if (eglContext == EGL14.EGL_NO_CONTEXT) createContext()
        surface = EGL14.eglCreateWindowSurface(display, config, target, intArrayOf(EGL14.EGL_NONE), 0)
        check(surface != EGL14.EGL_NO_SURFACE) { "No EGL surface: ${EGL14.eglGetError()}" }
        check(EGL14.eglMakeCurrent(display, surface, surface, eglContext)) { "EGL refused the surface" }
        if (program == 0) createObjects()
    }

    /** Lets go of the surface but keeps the textures for the next one. */
    fun detach() {
        if (surface == EGL14.EGL_NO_SURFACE) return
        EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
        EGL14.eglDestroySurface(display, surface)
        surface = EGL14.EGL_NO_SURFACE
    }

    fun release() {
        detach()
        if (eglContext != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(display, eglContext)
        if (display != EGL14.EGL_NO_DISPLAY) EGL14.eglTerminate(display)
        display = EGL14.EGL_NO_DISPLAY
        eglContext = EGL14.EGL_NO_CONTEXT
        program = 0
        locations.clear()
        scene = null
    }

    val attached get() = surface != EGL14.EGL_NO_SURFACE

    /** Uploads a scene. Its picture is freed afterwards, the GPU has its own copy. */
    fun show(next: Scene) {
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_2D, textures[0])
        GLUtils.texImage2D(GL_TEXTURE_2D, 0, next.picture, 0)
        glGenerateMipmap(GL_TEXTURE_2D)
        pictureWidth = next.picture.width
        pictureHeight = next.picture.height
        next.picture.recycle()
        next.masks.forEachIndexed { i, data ->
            val used = i * 4 < next.count
            upload(textures[1 + i], if (used) next.maskWidth else 1, if (used) next.maskHeight else 1, data)
        }
        scene = next
    }

    /** Draws the scene cropped to fill the screen. Returns false when the GPU context was lost. */
    fun draw(width: Int, height: Int, phase: Float, scroll: Float): Boolean {
        glViewport(0, 0, width, height)
        glClearColor(0.098f, 0.106f, 0.102f, 1f)
        glClear(GL_COLOR_BUFFER_BIT)
        scene?.let { s ->
            val scale = max(width.toFloat() / pictureWidth, height.toFloat() / pictureHeight)
            val w = pictureWidth * scale
            val h = pictureHeight * scale
            val x = (width - w) * scroll
            val y = (height - h) / 2
            glUseProgram(program)
            for (unit in 0..2) {
                glActiveTexture(GL_TEXTURE0 + unit)
                glBindTexture(GL_TEXTURE_2D, textures[unit])
            }
            glUniform1i(at("u_image"), 0)
            glUniform1i(at("u_masksA"), 1)
            glUniform1i(at("u_masksB"), 2)
            glUniform4f(at("u_view"), 2 * w / width, -2 * h / height, 2 * x / width - 1, 1 - 2 * y / height)
            glUniform1f(at("u_aspect"), pictureWidth.toFloat() / pictureHeight)
            glUniform1f(at("u_lod"), max(0f, log2(1 / scale)))
            glUniform1f(at("u_phase"), phase)
            glUniform1i(at("u_count"), s.count)
            if (s.count > 0) {
                glUniform1iv(at("u_kind"), s.count, s.kind, 0)
                glUniform2fv(at("u_dir"), s.count, s.dir, 0)
                glUniform4fv(at("u_motion"), s.count, s.motion, 0)
                glUniform4fv(at("u_extra"), s.count, s.extra, 0)
                glUniform2fv(at("u_span"), s.count, s.span, 0)
            }
            glDrawArrays(GL_TRIANGLE_STRIP, 0, 4)
        }
        return EGL14.eglSwapBuffers(display, surface) || EGL14.eglGetError() != EGL14.EGL_CONTEXT_LOST
    }

    private fun at(name: String) = locations.getOrPut(name) { glGetUniformLocation(program, name) }

    private fun createContext() {
        display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        check(EGL14.eglInitialize(display, IntArray(1), 0, IntArray(1), 0)) { "EGL did not start" }
        val wanted = intArrayOf(
            EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_RENDERABLE_TYPE, 0x40, // EGL_OPENGL_ES3_BIT
            EGL14.EGL_NONE,
        )
        val configs = arrayOfNulls<EGLConfig>(1)
        val found = IntArray(1)
        EGL14.eglChooseConfig(display, wanted, 0, configs, 0, 1, found, 0)
        check(found[0] > 0) { "No OpenGL ES 3 support" }
        config = configs[0]
        eglContext = EGL14.eglCreateContext(
            display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0,
        )
        check(eglContext != EGL14.EGL_NO_CONTEXT) { "No OpenGL ES 3 context" }
    }

    private fun createObjects() {
        program = glCreateProgram()
        for ((type, name) in listOf(GL_VERTEX_SHADER to "quad.vert", GL_FRAGMENT_SHADER to "drift.frag")) {
            val source = context.assets.open("web/shaders/$name").bufferedReader().use { it.readText() }
            val shader = glCreateShader(type)
            glShaderSource(shader, source)
            glCompileShader(shader)
            val ok = IntArray(1)
            glGetShaderiv(shader, GL_COMPILE_STATUS, ok, 0)
            check(ok[0] != 0) { "$name: ${glGetShaderInfoLog(shader)}" }
            glAttachShader(program, shader)
            glDeleteShader(shader)
        }
        glLinkProgram(program)
        val ok = IntArray(1)
        glGetProgramiv(program, GL_LINK_STATUS, ok, 0)
        check(ok[0] != 0) { "Shaders did not link: ${glGetProgramInfoLog(program)}" }

        glGenTextures(3, textures, 0)
        textures.forEachIndexed { i, texture ->
            glBindTexture(GL_TEXTURE_2D, texture)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, if (i == 0) GL_LINEAR_MIPMAP_LINEAR else GL_LINEAR)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR)
            val wrap = if (i == 0) GL_MIRRORED_REPEAT else GL_CLAMP_TO_EDGE
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, wrap)
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, wrap)
        }
    }

    private fun upload(texture: Int, width: Int, height: Int, data: ByteBuffer) {
        glBindTexture(GL_TEXTURE_2D, texture)
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, width, height, 0, GL_RGBA, GL_UNSIGNED_BYTE, data)
    }
}
