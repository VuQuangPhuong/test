import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource-variable/bricolage-grotesque'
import './style.css'
import { push, setupBack } from './ui.js'
import { home } from './screens/home.js'
import { startVision } from './lib/vision.js'
import { startScan } from './lib/scan.js'
import { cleanExports, isNative } from './lib/output.js'

push(home)
setupBack()
startScan()
startVision()
cleanExports()
navigator.storage?.persist?.().catch(() => {})
if (!isNative && 'serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('sw.js')
