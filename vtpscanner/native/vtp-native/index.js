import { registerPlugin } from '@capacitor/core'

/**
 * composeEmail({ subject, body, files: ['file://…'] })  → { opened: boolean }
 *   opened=false khi máy chưa có ứng dụng/tài khoản mail; phía gọi tự chuyển sang bảng chia sẻ.
 * saveToDownloads({ file: 'file://…', name, mime })     → { location: string }  (chỉ Android)
 */
export const VtpNative = registerPlugin('VtpNative')
