import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Pacer } from './Pacer'
import './style.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Pacer />
  </StrictMode>
)
