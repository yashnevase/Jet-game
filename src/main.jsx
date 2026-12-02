import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { SortieApp } from './sortie/SortieApp.jsx';
import './styles.css';

function FlightGame() {
  const [classic, setClassic] = useState(false);
  if (!classic) return <SortieApp onClassic={() => setClassic(true)} />;
  return <>
    <App />
    <button className="classic-return" onClick={() => setClassic(false)}>3D Island Sortie</button>
  </>;
}

createRoot(document.getElementById('root')).render(<FlightGame />);
