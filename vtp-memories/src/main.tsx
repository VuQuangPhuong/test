import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import './fonts.css';
import './index.css';
import { App } from './App';
import { applyPrefs } from './ui/prefs';
import { startPwa } from './pwa';

applyPrefs();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyPrefs());
startPwa();
createRoot(document.getElementById('root')!).render(<StrictMode><MotionConfig reducedMotion="user"><HashRouter><App /></HashRouter></MotionConfig></StrictMode>);
