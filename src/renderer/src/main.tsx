import React from 'react'
import ReactDOM from 'react-dom/client'
import '@renderer/styles/themes.css'
import { installTauriSolisApi } from '@renderer/bridge/tauriSolisApi'
import App from '@renderer/App'

installTauriSolisApi()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
