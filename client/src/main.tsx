import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { replaceMissingClicks } from './lib/missing-clicks'
import { listenForNotificationLinks } from './lib/notification-link'
import { preventZoom } from './lib/prevent-zoom'

preventZoom()
replaceMissingClicks()
listenForNotificationLinks()
// iOS Safari applies :active only where something listens for touches
document.body.addEventListener('touchstart', () => {}, { passive: true })

createRoot(document.getElementById('root')!).render(
  <App />
)
