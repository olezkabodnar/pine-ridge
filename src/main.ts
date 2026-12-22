import './ui/styles.css';
import { Game } from './core/Game';

const game = new Game(document.getElementById('view')!, document.getElementById('hud')!);
game.start();

// Handy for tuning from the browser console, e.g. __game.sim.car
if (import.meta.env.DEV || import.meta.env.MODE === 'test') Object.assign(window, { __game: game });
