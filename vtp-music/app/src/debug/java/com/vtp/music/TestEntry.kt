package com.vtp.music

import com.vtp.music.audio.AudioConverter
import com.vtp.music.data.Backup
import com.vtp.music.data.LibraryRepository
import com.vtp.music.data.MediaFiles
import com.vtp.music.data.MusicDao
import com.vtp.music.data.SettingsRepository
import com.vtp.music.data.TaskDao
import com.vtp.music.download.TaskEngine
import com.vtp.music.playback.EqController
import com.vtp.music.playback.Levels
import com.vtp.music.playback.PlayerConnection
import com.vtp.music.playback.SleepTimer
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent

/** Chỉ có trong bản debug: cho phép kiểm thử trên thiết bị truy cập các thành phần thật. */
@EntryPoint
@InstallIn(SingletonComponent::class)
interface TestEntry {
    fun converter(): AudioConverter; fun files(): MediaFiles; fun engine(): TaskEngine; fun music(): MusicDao; fun tasks(): TaskDao
    fun settings(): SettingsRepository; fun library(): LibraryRepository; fun player(): PlayerConnection; fun sleep(): SleepTimer
    fun levels(): Levels; fun eq(): EqController; fun backup(): Backup
}
