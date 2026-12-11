import '@fontsource-variable/manrope';
import '@fontsource-variable/fraunces';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { startPwa } from './lib/pwa.js';

startPwa({ production: import.meta.env.PROD });

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
