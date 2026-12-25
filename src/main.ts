import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { loadIndex, textFont } from './lib/data.ts';
import { keepOffline } from './lib/offline.svelte.ts';
import { probe } from './lib/theme.ts';

void textFont('Naskh').catch(() => {});
void textFont('Literata').catch(() => {});
await Promise.all([loadIndex(), probe()]);
mount(App, { target: document.getElementById('app')! });
keepOffline();
