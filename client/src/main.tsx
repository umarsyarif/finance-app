import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { preventZoom } from './lib/prevent-zoom'

preventZoom()
// iOS Safari applies :active only where something listens for touches
document.body.addEventListener('touchstart', () => {}, { passive: true })

createRoot(document.getElementById('root')!).render(
  <App />
)
