package com.tencent.qgame.animplayer

import android.opengl.GLES20.*
import com.tencent.qgame.animplayer.util.ShaderUtil
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.roundToInt

internal class NineSlicePass(
    private val sourceWidth: Int,
    private val sourceHeight: Int,
    private val verticalEdgesPx: Float,
) {
    private val texture = IntArray(1)
    private val framebuffer = IntArray(1)
    private val vertices = ByteBuffer.allocateDirect(VERTEX_COUNT * STRIDE_BYTES)
        .order(ByteOrder.nativeOrder())
        .asFloatBuffer()
    private val sourceX = floatArrayOf(0f, .41f, .62f, 1f)
    private val sourceY = floatArrayOf(0f, .42f, .625f, 1f)
    private val targetWidth: Int
    private val targetHeight: Int
    private var lastWidth = 0
    private var lastHeight = 0
    private val program: Int
    private val positionLocation: Int
    private val coordinatesLocation: Int
    private val textureLocation: Int

    init {
        require(sourceWidth > 0 && sourceHeight > 0)
        val maxTextureSize = IntArray(1)
        glGetIntegerv(GL_MAX_TEXTURE_SIZE, maxTextureSize, 0)
        val sizeLimit = minOf(maxTextureSize[0], 2048)
        check(sizeLimit > 0) { "VAP 九宫格无法创建纹理" }
        val scale = minOf(1f, sizeLimit.toFloat() / maxOf(sourceWidth, sourceHeight))
        targetWidth = (sourceWidth * scale).roundToInt().coerceAtLeast(1)
        targetHeight = (sourceHeight * scale).roundToInt().coerceAtLeast(1)

        program = ShaderUtil.createProgram(VERTEX_SHADER, FRAGMENT_SHADER)
        positionLocation = glGetAttribLocation(program, "position")
        coordinatesLocation = glGetAttribLocation(program, "coordinates")
        textureLocation = glGetUniformLocation(program, "image")
        glGenTextures(1, texture, 0)
        glBindTexture(GL_TEXTURE_2D, texture[0])
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR)
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR)
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE)
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE)
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, targetWidth, targetHeight, 0, GL_RGBA, GL_UNSIGNED_BYTE, null)
        glGenFramebuffers(1, framebuffer, 0)
        glBindFramebuffer(GL_FRAMEBUFFER, framebuffer[0])
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, texture[0], 0)
        val status = glCheckFramebufferStatus(GL_FRAMEBUFFER)
        glBindFramebuffer(GL_FRAMEBUFFER, 0)
        if (status != GL_FRAMEBUFFER_COMPLETE) {
            release()
            error("VAP 九宫格无法创建帧缓冲（$status）")
        }
    }

    fun bindFrame() {
        glBindFramebuffer(GL_FRAMEBUFFER, framebuffer[0])
        glViewport(0, 0, targetWidth, targetHeight)
    }

    fun present(width: Int, height: Int) {
        if (width <= 0 || height <= 0) {
            return
        }
        if (width != lastWidth || height != lastHeight) {
            resize(width, height)
        }
        glBindFramebuffer(GL_FRAMEBUFFER, 0)
        glViewport(0, 0, width, height)
        glUseProgram(program)
        glActiveTexture(GL_TEXTURE0)
        glBindTexture(GL_TEXTURE_2D, texture[0])
        glUniform1i(textureLocation, 0)
        // 透明度已由原生 VAP 帧合成，第二遍绘制直接拷贝 RGBA。
        val wasBlending = glIsEnabled(GL_BLEND)
        glDisable(GL_BLEND)
        glEnableVertexAttribArray(positionLocation)
        glEnableVertexAttribArray(coordinatesLocation)
        vertices.position(0)
        glVertexAttribPointer(positionLocation, 2, GL_FLOAT, false, STRIDE_BYTES, vertices)
        vertices.position(2)
        glVertexAttribPointer(coordinatesLocation, 2, GL_FLOAT, false, STRIDE_BYTES, vertices)
        glDrawArrays(GL_TRIANGLES, 0, VERTEX_COUNT)
        glDisableVertexAttribArray(positionLocation)
        glDisableVertexAttribArray(coordinatesLocation)
        if (wasBlending) {
            glEnable(GL_BLEND)
        }
    }

    fun release() {
        glBindFramebuffer(GL_FRAMEBUFFER, 0)
        glDeleteFramebuffers(1, framebuffer, 0)
        glDeleteTextures(1, texture, 0)
        glDeleteProgram(program)
    }

    private fun resize(width: Int, height: Int) {
        lastWidth = width
        lastHeight = height
        val horizontalInset = sourceX[1] + 1f - sourceX[2]
        val verticalInset = sourceY[1] + 1f - sourceY[2]
        val baseHeight = verticalEdgesPx / verticalInset
        val baseWidth = baseHeight * sourceWidth / sourceHeight
        val scale = minOf(1f, width / (baseWidth * horizontalInset), height / verticalEdgesPx)
        val edgeWidth = baseWidth * scale
        val edgeHeight = baseHeight * scale
        val destinationX = floatArrayOf(0f, edgeWidth * sourceX[1], width - edgeWidth * (1f - sourceX[2]), width.toFloat())
        val destinationY = floatArrayOf(0f, edgeHeight * sourceY[1], height - edgeHeight * (1f - sourceY[2]), height.toFloat())

        vertices.clear()
        fun vertex(x: Int, y: Int) {
            vertices.put(destinationX[x] * 2f / width - 1f)
            vertices.put(1f - destinationY[y] * 2f / height)
            vertices.put(sourceX[x])
            vertices.put(1f - sourceY[y])
        }
        for (row in 0..2) {
            for (column in 0..2) {
                vertex(column, row)
                vertex(column, row + 1)
                vertex(column + 1, row)
                vertex(column + 1, row)
                vertex(column, row + 1)
                vertex(column + 1, row + 1)
            }
        }
    }

    private companion object {
        const val STRIDE_BYTES = 4 * Float.SIZE_BYTES
        const val VERTEX_COUNT = 9 * 6
        const val VERTEX_SHADER = """
            attribute vec2 position;
            attribute vec2 coordinates;
            varying vec2 uv;
            void main() {
                gl_Position = vec4(position, 0.0, 1.0);
                uv = coordinates;
            }
        """
        const val FRAGMENT_SHADER = """
            precision mediump float;
            uniform sampler2D image;
            varying vec2 uv;
            void main() {
                gl_FragColor = texture2D(image, uv);
            }
        """
    }
}
