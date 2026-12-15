import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'

const tg = window.Telegram?.WebApp
tg?.ready()
tg?.expand()

// Prevent accidental pinch/double-tap zoom inside the Mini App.
// Inputs retain normal focus and keyboard behavior.
document.addEventListener('gesturestart', event => event.preventDefault(), { passive: false })
document.addEventListener('gesturechange', event => event.preventDefault(), { passive: false })
document.addEventListener('gestureend', event => event.preventDefault(), { passive: false })
let lastTouchEnd = 0
document.addEventListener('touchend', event => {
  const now = Date.now()
  if (now - lastTouchEnd <= 300) event.preventDefault()
  lastTouchEnd = now
}, { passive: false })

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
)
