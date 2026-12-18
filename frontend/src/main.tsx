import React from 'react'
import ReactDOM from 'react-dom/client'
import './styles.css'

const App=React.lazy(()=>import.meta.env.VITE_PUBLIC_WEB==='true'?import('./WebApp'):import('./App'))
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><React.Suspense fallback={<p style={{padding:32}}>Đang tải Brilliant Tracker…</p>}><App/></React.Suspense></React.StrictMode>)
