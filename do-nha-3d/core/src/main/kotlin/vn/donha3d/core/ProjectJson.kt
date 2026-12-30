package vn.donha3d.core

import kotlinx.serialization.json.Json

object ProjectJson {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = false }
    fun encode(p: Project) = json.encodeToString(Project.serializer(), p)
    fun decode(s: String) = json.decodeFromString(Project.serializer(), s).also { require(it.schema <= 1) { "Dự án được tạo bằng phiên bản mới hơn" } }
}
