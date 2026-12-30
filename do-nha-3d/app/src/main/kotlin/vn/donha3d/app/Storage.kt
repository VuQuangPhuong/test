package vn.donha3d.app

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import vn.donha3d.core.Project
import vn.donha3d.core.ProjectJson
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

private const val GCM = "AES/GCM/NoPadding"

/** Khóa bọc nằm trong Android Keystore, không bao giờ rời khỏi đó. */
interface MasterKey {
    fun get(create: Boolean): SecretKey
}

object KeystoreMasterKey : MasterKey {
    private const val ALIAS = "donha3d.master.v1"
    override fun get(create: Boolean): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        if (!create) throw IOException("Không còn khóa giải mã trên máy này")
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build(),
            )
            generateKey()
        }
    }
}

/**
 * Mã hóa phong bì: khóa dữ liệu AES-256 ngẫu nhiên được bọc bằng khóa trong Keystore, tệp mã hóa AES-GCM
 * của hệ thống. Tên tệp nằm trong dữ liệu xác thực, nên tráo tệp giữa các dự án sẽ bị phát hiện.
 */
class Vault(private val root: File, private val master: MasterKey) {
    private val key: SecretKey by lazy(::loadKey)

    private fun loadKey(): SecretKey {
        val f = File(root, "khoa.bin")
        if (f.exists()) return SecretKeySpec(open(master.get(false), f.readBytes(), "khoa.bin"), "AES")
        // Còn dữ liệu mà mất tệp khóa thì báo lỗi, không tạo khóa mới đè lên.
        if (root.list()?.any { File(root, it).isDirectory } == true) throw IOException("Thiếu tệp khóa của dữ liệu đã lưu")
        val raw = ByteArray(32).also(SecureRandom()::nextBytes)
        root.mkdirs()
        writeAtomic(f, seal(master.get(true), raw, "khoa.bin"))
        return SecretKeySpec(raw, "AES")
    }

    private fun seal(k: SecretKey, data: ByteArray, name: String): ByteArray {
        val c = Cipher.getInstance(GCM).apply { init(Cipher.ENCRYPT_MODE, k); updateAAD(name.toByteArray()) }
        return MAGIC + c.iv + c.doFinal(data)
    }

    private fun open(k: SecretKey, blob: ByteArray, name: String): ByteArray {
        if (blob.size < MAGIC.size + 28 || !blob.copyOf(MAGIC.size).contentEquals(MAGIC)) throw IOException("Tệp dữ liệu hỏng")
        val c = Cipher.getInstance(GCM).apply {
            init(Cipher.DECRYPT_MODE, k, GCMParameterSpec(128, blob, MAGIC.size, 12)); updateAAD(name.toByteArray())
        }
        return c.doFinal(blob, MAGIC.size + 12, blob.size - MAGIC.size - 12)
    }

    fun write(path: String, data: ByteArray) {
        val blob = seal(key, data, path) // lấy khóa trước khi tạo thư mục, vì loadKey coi thư mục là dấu hiệu đã có dữ liệu
        File(root, path).let { it.parentFile!!.mkdirs(); writeAtomic(it, blob) }
    }

    fun read(path: String): ByteArray = open(key, File(root, path).readBytes(), path)

    /** Ghi ra tệp tạm, đồng bộ xuống bộ nhớ rồi mới đổi tên. Mất điện giữa chừng vẫn còn bản cũ. */
    private fun writeAtomic(f: File, bytes: ByteArray) {
        val tmp = File(f.path + ".tmp")
        FileOutputStream(tmp).use { it.write(bytes); it.fd.sync() }
        if (!tmp.renameTo(f)) throw IOException("Không ghi được dữ liệu")
    }

    private companion object { val MAGIC = "DN3D1".toByteArray() }
}

@Serializable
data class ProjectMeta(
    val id: String, val name: String, val updatedAt: Long, val points: Int, val edges: Int, val photos: Int,
    val version: Int = 0, val simulated: Boolean = false, val broken: Boolean = false,
)

class ProjectStore(private val root: File, master: MasterKey) {
    private val vault = Vault(root, master)

    private fun dir(id: String) = File(root, id).also { require(Regex("[A-Za-z0-9-]+").matches(id)) }

    fun list(): List<ProjectMeta> = root.listFiles { f -> f.isDirectory }.orEmpty().map { d ->
        runCatching { Json.decodeFromString(ProjectMeta.serializer(), vault.read("${d.name}/meta.bin").decodeToString()) }
            .getOrElse { ProjectMeta(d.name, "Dự án không đọc được", d.lastModified(), 0, 0, 0, broken = true) }
    }.sortedByDescending { it.updatedAt }

    @Synchronized fun save(p: Project) {
        val f = File(dir(p.id), "duan.bin")
        if (f.exists()) f.copyTo(File(dir(p.id), "duan.truoc.bin"), overwrite = true)
        vault.write("${p.id}/duan.bin", ProjectJson.encode(p).encodeToByteArray())
        val m = ProjectMeta(p.id, p.name, p.updatedAt, p.points.size, p.edges.size, p.photos.size, p.version, p.simulated)
        vault.write("${p.id}/meta.bin", Json.encodeToString(ProjectMeta.serializer(), m).encodeToByteArray())
    }

    fun load(id: String): Project = ProjectJson.decode(vault.read("${dir(id).name}/duan.bin").decodeToString())

    fun saveVersion(p: Project) = vault.write("${dir(p.id).name}/ban-${p.version}.bin", ProjectJson.encode(p).encodeToByteArray())
    fun loadVersion(id: String, v: Int): Project = ProjectJson.decode(vault.read("${dir(id).name}/ban-$v.bin").decodeToString())

    fun delete(id: String) = dir(id).deleteRecursively()

    fun duplicate(id: String, newId: String, name: String, at: Long): Project {
        val src = load(id)
        for (ph in src.photos) runCatching { readPhoto(id, ph.id) }.onSuccess { writePhoto(newId, ph.id, it) }
        return src.copy(id = newId, name = name, createdAt = at, updatedAt = at, version = 0).also(::save)
    }

    fun writePhoto(projectId: String, photoId: String, jpeg: ByteArray) = vault.write("${dir(projectId).name}/anh/$photoId.bin", jpeg)
    fun readPhoto(projectId: String, photoId: String) = vault.read("${dir(projectId).name}/anh/$photoId.bin")
    fun deletePhoto(projectId: String, photoId: String) = File(dir(projectId), "anh/$photoId.bin").delete()
}
