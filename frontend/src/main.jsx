import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './user/index.css'
import App from './user/App.jsx'
import { clearLegacyBrowserData } from './lib/browserStorage.js'

// Dọn khóa lưu trữ từ các phiên bản cũ trước khi khởi tạo React.
clearLegacyBrowserData()

// Gắn component App vào điểm vào #root của index.html.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
