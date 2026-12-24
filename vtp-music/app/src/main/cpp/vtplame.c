#include <jni.h>
#include <stdint.h>
#include "lame.h"

#define FN(name) JNICALL Java_com_vtp_music_audio_LameEncoder_##name

JNIEXPORT jlong FN(nativeInit)(JNIEnv *env, jclass c, jint sampleRate, jint channels, jint kbps) {
    lame_t l = lame_init();
    if (!l) return 0;
    lame_set_in_samplerate(l, sampleRate);
    lame_set_num_channels(l, channels);
    lame_set_mode(l, channels == 1 ? MONO : JOINT_STEREO);
    lame_set_brate(l, kbps);
    lame_set_quality(l, 2);
    lame_set_bWriteVbrTag(l, 1);          /* khung Info: cần cho gapless */
    lame_set_write_id3tag_automatic(l, 0);
    if (lame_init_params(l) < 0) { lame_close(l); return 0; }
    return (jlong) (intptr_t) l;
}

JNIEXPORT jint FN(nativeOutRate)(JNIEnv *env, jclass c, jlong h) {
    return lame_get_out_samplerate((lame_t) (intptr_t) h);
}

JNIEXPORT jint FN(nativeEncode)(JNIEnv *env, jclass c, jlong h, jshortArray pcm, jint frames, jint channels, jbyteArray out) {
    lame_t l = (lame_t) (intptr_t) h;
    jsize outSize = (*env)->GetArrayLength(env, out);
    if ((jlong) frames * channels > (*env)->GetArrayLength(env, pcm)) return -100;
    jshort *in = (*env)->GetPrimitiveArrayCritical(env, pcm, 0);
    if (!in) return -101;
    jbyte *o = (*env)->GetPrimitiveArrayCritical(env, out, 0);
    int n = -101;
    if (o) {
        n = channels == 1
            ? lame_encode_buffer(l, in, in, frames, (unsigned char *) o, outSize)
            : lame_encode_buffer_interleaved(l, in, frames, (unsigned char *) o, outSize);
        (*env)->ReleasePrimitiveArrayCritical(env, out, o, 0);
    }
    (*env)->ReleasePrimitiveArrayCritical(env, pcm, in, JNI_ABORT);
    return n;
}

JNIEXPORT jint FN(nativeFlush)(JNIEnv *env, jclass c, jlong h, jbyteArray out) {
    jbyte *o = (*env)->GetByteArrayElements(env, out, 0);
    if (!o) return -101;
    int n = lame_encode_flush((lame_t) (intptr_t) h, (unsigned char *) o, (*env)->GetArrayLength(env, out));
    (*env)->ReleaseByteArrayElements(env, out, o, 0);
    return n;
}

JNIEXPORT jint FN(nativeInfoTag)(JNIEnv *env, jclass c, jlong h, jbyteArray out) {
    jbyte *o = (*env)->GetByteArrayElements(env, out, 0);
    if (!o) return -101;
    int n = (int) lame_get_lametag_frame((lame_t) (intptr_t) h, (unsigned char *) o, (*env)->GetArrayLength(env, out));
    (*env)->ReleaseByteArrayElements(env, out, o, 0);
    return n;
}

JNIEXPORT void FN(nativeClose)(JNIEnv *env, jclass c, jlong h) {
    lame_close((lame_t) (intptr_t) h);
}
