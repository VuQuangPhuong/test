package com.vtp.shotcamera.imaging

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/** Ký mã SHA-256 bằng khóa nằm trong Android Keystore; khóa riêng không rời khỏi máy. */
object Signer {
    private const val ALIAS = "vtp_photo_sign_v1"

    private fun store() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    @Synchronized
    private fun ensure() {
        if (store().containsAlias(ALIAS)) return
        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore").apply {
            initialize(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY)
                    .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256).build(),
            )
        }.generateKeyPair()
    }

    fun sign(text: String): String? = runCatching {
        ensure()
        val k = store().getKey(ALIAS, null) as java.security.PrivateKey
        Signature.getInstance("SHA256withECDSA").run { initSign(k); update(text.toByteArray()); Base64.encodeToString(sign(), Base64.NO_WRAP) }
    }.getOrNull()

    fun verify(text: String, signature: String): Boolean = runCatching {
        Signature.getInstance("SHA256withECDSA").run {
            initVerify(store().getCertificate(ALIAS).publicKey); update(text.toByteArray())
            verify(Base64.decode(signature, Base64.NO_WRAP))
        }
    }.getOrDefault(false)
}
