import { h, useEffect, useState } from './preact.js';
import htm from './htm.js';
import { isRestrictedEffect } from './efectos-restringidos.js';
import { PREMIOS_DONANTES } from './premios-donantes.js';

const html = htm.bind(h);

// New, versioned IDs keep earlier store purchases and price overrides from
// reappearing when WebXDC replays this room's permanent update history.
export const SHOP_ITEMS = [
  // Nick — cosmetics apply immediately when purchased.
  { id: 'v2-nick-fuego', name: 'Nick Fuego', emoji: '🔥', price: 35, category: 'nick', storeCategory: 'nick', description: 'Llamas naranjas suben junto a tu nombre.', apply: 'nick', art: 'flame' },
  { id: 'v2-nick-neon-rosa', name: 'Nick Neón Rosa', emoji: '💗', price: 40, category: 'nick', storeCategory: 'nick', description: 'Letras rosadas que parpadean como un letrero.', apply: 'nick', art: 'neon' },
  { id: 'v2-nick-arcoiris', name: 'Nick Arcoíris', emoji: '🌈', price: 40, category: 'nick', storeCategory: 'nick', description: 'Un degradado que cambia de color.', apply: 'nick', art: 'rainbow' },
  { id: 'v2-nick-corazones', name: 'Nick Corazones', emoji: '💗', price: 30, category: 'nick', storeCategory: 'nick', description: 'Corazones rosados flotan junto a tu nombre.', apply: 'nick', art: 'hearts' },
  { id: 'v2-nick-hielo', name: 'Nick Hielo', emoji: '❄️', price: 30, category: 'nick', storeCategory: 'nick', description: 'Brillo azul frío con destellos de hielo.', apply: 'nick', art: 'ice' },
  { id: 'v2-nick-corona-chiquita', name: 'Nick Corona', emoji: '👑', price: 35, category: 'nick', storeCategory: 'nick', description: 'Una corona dorada brilla al lado de tu nombre.', apply: 'nick', art: 'crown' },
  { id: 'v2-nick-galaxia', name: 'Nick Galaxia', emoji: '🌌', price: 35, category: 'nick', storeCategory: 'nick', description: 'Tonos morados con estrellitas que brillan.', apply: 'nick', art: 'galaxy' },
  { id: 'v2-nick-diamante', name: 'Nick Diamante', emoji: '💎', price: 40, category: 'nick', storeCategory: 'nick', description: 'Un brillo cristalino recorre tu nombre.', apply: 'nick', art: 'diamond' },
  { id: 'v2-nick-gigante', name: 'Nick Gigante', emoji: '✨', price: 25, category: 'nick', storeCategory: 'nick', description: 'Tu nombre entra grande con un rebote.', apply: 'nick', art: 'bounce' },

  // Profile frames and backgrounds.
  { id: 'v2-marco-fuego', name: 'Marco Fuego', emoji: '🔥', price: 45, category: 'frame', storeCategory: 'profile', description: 'Llamas animadas recorren el borde del perfil.', apply: 'frame', art: 'profile-flame' },
  { id: 'v2-marco-neon', name: 'Marco Neón', emoji: '💗', price: 45, category: 'frame', storeCategory: 'profile', description: 'Un borde rosa y morado que late.', apply: 'frame', art: 'profile-neon' },
  { id: 'v2-fondo-confetti', name: 'Fondo Confetti', emoji: '🎊', price: 40, category: 'background', storeCategory: 'profile', description: 'Confetti de colores cae en tu perfil.', apply: 'background', art: 'confetti' },
  { id: 'v2-fondo-burbujas', name: 'Fondo Burbujas', emoji: '🫧', price: 35, category: 'background', storeCategory: 'profile', description: 'Burbujas rosadas suben por el fondo.', apply: 'background', art: 'bubbles' },
  { id: 'v2-fondo-estrellas', name: 'Fondo Estrellas', emoji: '🌟', price: 35, category: 'background', storeCategory: 'profile', description: 'Cielo oscuro con estrellas parpadeantes.', apply: 'background', art: 'stars' },
  { id: 'v2-foto-brillo', name: 'Foto con Brillo', emoji: '✨', price: 50, category: 'frame', storeCategory: 'profile', description: 'Destellos dorados pasan sobre el borde del perfil.', apply: 'frame', art: 'profile-shine' },
  { id: 'marco-corazones', name: 'Marco Corazones', emoji: '💗', price: 40, category: 'frame', storeCategory: 'profile', description: 'Un borde rosa late con un brillo de corazón.', apply: 'frame', art: 'profile-hearts' },
  { id: 'marco-fuego-vip', name: 'Marco Fuego VIP', emoji: '🔥', price: 45, category: 'frame', storeCategory: 'profile', description: 'Un marco naranja y rojo palpita como fuego.', apply: 'frame', art: 'profile-fire-vip' },
  { id: 'marco-neon-reina', name: 'Marco Neón Reina', emoji: '👑', price: 50, category: 'frame', storeCategory: 'profile', description: 'Luces rosadas, azules y doradas parpadean como focos de fiesta.', apply: 'frame', art: 'profile-neon-reina' },

  // Chat stickers. category:'sticker' is used by the room chat inventory.
  { id: 'v2-sticker-corazon-explota', name: 'Corazón Explosión', emoji: '💖', stickerEmoji: '♥', stickerText: '¡PUM!', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Un corazón crece y estalla en corazoncitos.', art: 'sticker-heart' },
  { id: 'v2-sticker-beso-volador', name: 'Beso Volador', emoji: '💋', stickerEmoji: '♥', stickerText: '¡MUA!', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Un beso vuela dejando destellos.', art: 'sticker-kiss' },
  { id: 'v2-sticker-aplausos', name: 'Aplausos', emoji: '👏', stickerEmoji: '👏', stickerText: '¡BRAVO!', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Dos palmas se juntan con estrellitas.', art: 'sticker-applause' },
  { id: 'v2-sticker-risa', name: 'Risa', emoji: '😂', stickerEmoji: '☺', stickerText: 'JA, JA', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Una carita original ríe y lanza lágrimas.', art: 'sticker-laugh' },
  { id: 'v2-sticker-fuego', name: 'Fuego Dura', emoji: '🔥', stickerEmoji: '🔥', stickerText: 'DURA', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Una llama animada celebra el talento.', art: 'sticker-fire' },
  { id: 'v2-sticker-reina', name: 'Corona Reina', emoji: '👑', stickerEmoji: '♛', stickerText: 'REINA', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Una corona baja entre brillos dorados.', art: 'sticker-crown' },
  { id: 'v2-sticker-microfono-dj', name: 'Micro DJ', emoji: '🎙️', stickerEmoji: '♫', stickerText: '¡AL AIRE!', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Un micrófono morado con ondas de sonido.', art: 'sticker-mic' },
  { id: 'v2-sticker-te-quiero', name: 'Te Quiero', emoji: '💝', stickerEmoji: '♥', stickerText: 'TE QUIERO', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Texto cariñoso con corazones que laten.', art: 'sticker-love' },
  { id: 'v2-sticker-dinero', name: 'Lluvia de Dinero', emoji: '💸', stickerEmoji: '＄', stickerText: '¡LLUVIA!', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Billetes verdes originales caen por el chat.', art: 'sticker-money' },
  { id: 'v2-sticker-wow', name: 'WOW', emoji: '✨', stickerEmoji: 'WOW', stickerText: '¡WOW!', price: 10, category: 'sticker', storeCategory: 'chat', description: 'Un gran WOW rebota con destellos.', art: 'sticker-wow' },

  // Original, code-generated sounds.
  { id: 'v2-sonido-entrada-vip', name: 'Entrada VIP · ¡Llegó el rey!', emoji: '📯', price: 15, category: 'sound', storeCategory: 'sound', description: 'Fanfarria original y breve de trompetas sintetizadas.', apply: 'sound', sound: 'arrival', art: 'sound-trumpet' },
  { id: 'v3-sonido-entrada-reina', name: 'Entrada VIP · ¡Llegó la reina!', emoji: '👑', price: 15, category: 'sound', storeCategory: 'sound', description: 'Fanfarria original ascendente para celebrar una entrada VIP.', apply: 'sound', sound: 'queen-arrival', art: 'sound-trumpet' },
  { id: 'v2-sonido-aplauso', name: 'Aplausos', emoji: '👏', price: 15, category: 'sound', storeCategory: 'sound', description: 'Aplausos originales creados con audio sintético.', apply: 'sound', sound: 'applause', art: 'sound-applause' },
  { id: 'v2-sonido-beso', name: 'Beso', emoji: '💋', price: 15, category: 'sound', storeCategory: 'sound', description: 'Un muack breve generado con Web Audio.', apply: 'sound', sound: 'kiss', art: 'sound-kiss' },
  { id: 'v2-sonido-wow', name: 'WOW', emoji: '✨', price: 15, category: 'sound', storeCategory: 'sound', description: 'Efecto original de sorpresa ascendente.', apply: 'sound', sound: 'wow', art: 'sound-wow' },
  { id: 'v2-sonido-moneda', name: 'Monedas', emoji: '🪙', price: 15, category: 'sound', storeCategory: 'sound', description: 'Destellos sonoros de monedas cayendo.', apply: 'sound', sound: 'coin', art: 'sound-coins' },
  { id: 'v2-sonido-dj', name: 'Bocina DJ', emoji: '📢', price: 15, category: 'sound', storeCategory: 'sound', description: 'Bocina de aire corta, original y sintetizada. Solo DJ/admin.', apply: 'sound', sound: 'airhorn', djOnly: true, art: 'sound-horn' },
  { id: 'v3-sonido-pedo-comico', name: 'Efecto cómico 1', emoji: '💨', price: 15, category: 'sound', storeCategory: 'sound', description: 'Un efecto cómico breve.', apply: 'sound', audio: 'assets/apebble-fart-5-228245.mp3', art: 'sound-wow' },
  { id: 'v3-sonido-golpe', name: 'Golpe seco', emoji: '🥁', price: 15, category: 'sound', storeCategory: 'sound', description: 'Un sonido corto de golpe.', apply: 'sound', audio: 'assets/u_60prvfn0xb-thud-sound-effect-319090.mp3', art: 'sound-applause' },
  { id: 'v3-sonido-pedo-comico-2', name: 'Efecto cómico 2', emoji: '💨', price: 15, category: 'sound', storeCategory: 'sound', description: 'Una segunda variante del efecto cómico.', apply: 'sound', audio: 'assets/apebble-fart-4-228244.mp3', art: 'sound-wow' },
  { id: 'v3-sonido-grito-sorpresa', name: 'Grito sorpresa', emoji: '😱', price: 15, category: 'sound', storeCategory: 'sound', description: 'Un grito breve para una sorpresa.', apply: 'sound', audio: 'assets/alex_jauk-insane-funny-scream-199845.mp3', art: 'sound-horn' },
  { id: 'v3-sonido-bocina-wah', name: 'Bocina Wah-Wah', emoji: '📯', price: 15, category: 'sound', storeCategory: 'sound', description: 'Efecto de bocina cómica.', apply: 'sound', audio: 'assets/universfield-wah-wah-horn-117724.mp3', art: 'sound-horn' },
  { id: 'v3-sonido-trompeta-triste', name: 'Trompeta triste', emoji: '🎺', price: 15, category: 'sound', storeCategory: 'sound', description: 'Un efecto corto de trompeta triste.', apply: 'sound', audio: 'assets/universfield-sad-trumpet-278822.mp3', art: 'sound-trumpet' },
  { id: 'v3-sonido-tambor-comico', name: 'Tambor cómico', emoji: '🥁', price: 15, category: 'sound', storeCategory: 'sound', description: 'Un redoble cómico breve.', apply: 'sound', audio: 'assets/universfield-comedy-drum-02-250071.mp3', art: 'sound-applause' },
  { id: 'v3-sonido-wow-pop', name: '¡Wow!', emoji: '✨', price: 15, category: 'sound', storeCategory: 'sound', description: 'Un efecto de sorpresa con un sonido pop.', apply: 'sound', audio: 'assets/shrek_30-pop-wow-323262.mp3', art: 'sound-wow' },

  // The administrator's rotating frame is an app role effect, never sold.
  { id: 'marco-gira', name: 'Marco Arcoíris Giratorio de Admin', emoji: '🌈', price: 0, category: 'frame', storeCategory: 'profile', description: 'Efecto reservado a la administradora.', apply: 'frame', hiddenFromShop: true, adminOnly: true },
];

export const ECONOMY_INITIAL_STATE = { wallets: {}, inventories: {}, equipped: {}, shopPrices: {}, shopRestrictions: [], week: '', roomGift: null, giftEvents: [], giftThanks: [] };

let cosmeticAudioContext = null;

function getCosmeticAudioContext() {
  const AudioContextType = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextType) return null;
  if (!cosmeticAudioContext || cosmeticAudioContext.state === 'closed') cosmeticAudioContext = new AudioContextType();
  return cosmeticAudioContext;
}

function playOriginalShopSound(context, soundType) {
  if (!context) return false;
  if (context.state === 'suspended') {
    context.resume().then(() => playOriginalShopSound(context, soundType)).catch(() => {});
    return true;
  }
  if (context.state !== 'running') return false;

  const now = context.currentTime;
  let master;
  try {
    master = context.createGain();
    master.gain.value = 0.68;
    master.connect(context.destination);

    const note = (frequency, delay, duration, waveform = 'sine', volume = 0.12, endFrequency = frequency, filterType = '') => {
      const start = now + delay;
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      let lastNode = oscillator;
      if (filterType) {
        const filter = context.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.value = filterType === 'lowpass' ? 2200 : 1200;
        filter.Q.value = 0.75;
        oscillator.connect(filter);
        lastNode = filter;
      }
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (endFrequency !== frequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.018, duration * 0.18));
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      lastNode.connect(envelope);
      envelope.connect(master);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.025);
    };

    const clap = (delay, duration, volume) => {
      const length = Math.max(1, Math.floor(context.sampleRate * duration));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const decay = 1 - i / length;
        samples[i] = (Math.random() * 2 - 1) * decay * decay;
      }
      const source = context.createBufferSource();
      const highpass = context.createBiquadFilter();
      const envelope = context.createGain();
      const start = now + delay;
      source.buffer = buffer;
      highpass.type = 'highpass';
      highpass.frequency.value = 850;
      envelope.gain.setValueAtTime(volume, start);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(highpass);
      highpass.connect(envelope);
      envelope.connect(master);
      source.start(start);
      source.stop(start + duration + 0.01);
    };

    switch (soundType) {
      case 'arrival':
      case 'vip':
        [[523.25, 0], [659.25, 0.16], [783.99, 0.32]].forEach(([hz, delay]) => {
          note(hz, delay, 0.31, 'sawtooth', 0.07, hz * 1.008, 'lowpass');
          note(hz * 2, delay, 0.25, 'triangle', 0.025, hz * 2.01, 'lowpass');
        });
        break;
      case 'queen-arrival':
        [[659.25, 0], [783.99, 0.15], [987.77, 0.3]].forEach(([hz, delay]) => {
          note(hz, delay, 0.28, 'sawtooth', 0.075, hz * 1.01, 'lowpass');
          note(hz * 2, delay, 0.22, 'triangle', 0.023, hz * 2, 'lowpass');
        });
        note(1318.51, 0.47, 0.34, 'triangle', 0.045, 1318.51);
        break;
      case 'applause':
        for (let burst = 0; burst < 3; burst++) {
          for (let hit = 0; hit < 5; hit++) {
            const delay = burst * 0.31 + hit * 0.045 + (Math.random() - 0.5) * 0.016;
            clap(delay, 0.045 + Math.random() * 0.025, 0.12 + Math.random() * 0.035);
          }
        }
        break;
      case 'kiss':
        clap(0, 0.045, 0.09);
        note(800, 0.015, 0.16, 'triangle', 0.09, 1120);
        note(1050, 0.14, 0.22, 'sine', 0.085, 300);
        break;
      case 'wow':
        note(300, 0, 0.43, 'sine', 0.12, 1200);
        note(450, 0.045, 0.35, 'triangle', 0.045, 1500);
        break;
      case 'coin':
        note(1280, 0, 0.17, 'triangle', 0.11, 930);
        note(1660, 0.13, 0.2, 'triangle', 0.09, 1180);
        note(2980, 0, 0.1, 'sine', 0.025, 2470);
        break;
      case 'airhorn':
        [0, 0.31].forEach((delay) => {
          note(150, delay, 0.2, 'square', 0.075, 148, 'lowpass');
          note(185, delay, 0.19, 'sawtooth', 0.045, 183, 'lowpass');
        });
        break;
      default:
        master.disconnect();
        return false;
    }
    window.setTimeout(() => { try { master.disconnect(); } catch { /* Already released. */ } }, 1800);
    return true;
  } catch {
    try { master?.disconnect(); } catch { /* Ignore an unavailable audio output. */ }
    return false;
  }
}

// Audio original sintetizado en la app. Se usa la misma función para la
// prueba previa y para los efectos que acompañan una acción real.
function sonar(tipo, volume = 1) {
  let ctx;
  try { ctx = getCosmeticAudioContext(); } catch { return false; }
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    ctx.resume().then(() => sonar(tipo)).catch(() => {});
    return true;
  }
  const ahora = ctx.currentTime;
  const outputGain = ctx.createGain();
  outputGain.gain.value = Math.max(0, Math.min(1, Number(volume)));
  outputGain.connect(ctx.destination);

  if (tipo === 'aplausos') {
    for (let i = 0; i < 3; i++) {
      const ruido = ctx.createBufferSource();
      const buffer = ctx.createBuffer(1, 2000, ctx.sampleRate);
      const datos = buffer.getChannelData(0);
      for (let j = 0; j < 2000; j++) datos[j] = (Math.random() * 2 - 1) * 0.5;
      ruido.buffer = buffer;
      ruido.connect(outputGain);
      ruido.start(ahora + i * 0.18);
    }
  }

  if (tipo === 'beso') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, ahora);
    osc.frequency.exponentialRampToValueAtTime(300, ahora + 0.25);
    osc.connect(outputGain);
    osc.start(ahora);
    osc.stop(ahora + 0.3);
  }

  if (tipo === 'vip') {
    [523, 659, 784].forEach((nota, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = nota;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.15, ahora + i * 0.15);
      gain.gain.exponentialRampToValueAtTime(0.01, ahora + i * 0.15 + 0.3);
      osc.connect(gain);
      gain.connect(outputGain);
      osc.start(ahora + i * 0.15);
      osc.stop(ahora + i * 0.15 + 0.3);
    });
  }

  if (tipo === 'monedas') {
    [1200, 1600].forEach((nota, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = nota;
      osc.connect(outputGain);
      osc.start(ahora + i * 0.12);
      osc.stop(ahora + i * 0.12 + 0.15);
    });
  }

  if (tipo === 'bocina-dj') {
    [150, 150].forEach((nota, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = nota;
      osc.connect(outputGain);
      osc.start(ahora + i * 0.25);
      osc.stop(ahora + i * 0.25 + 0.2);
    });
  }

  if (tipo === 'wow') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, ahora);
    osc.frequency.exponentialRampToValueAtTime(1200, ahora + 0.4);
    osc.connect(outputGain);
    osc.start(ahora);
    osc.stop(ahora + 0.45);
  }
  window.setTimeout(() => { try { outputGain.disconnect(); } catch { /* Audio effect ended. */ } }, 1800);
  return ['aplausos', 'beso', 'vip', 'monedas', 'bocina-dj', 'wow'].includes(tipo);
}

export function playCosmeticSound(itemId, volume = 1) {
  const key = String(itemId || '');
  const item = SHOP_ITEMS.find((entry) => entry.id === key);
  const donorPrize = PREMIOS_DONANTES.find((entry) => entry.id === key && entry.sound);
  if (item?.audio) {
    try {
      const audio = new Audio(new URL(item.audio, document.baseURI).href);
      audio.preload = 'auto';
      audio.volume = 0.85 * Math.max(0, Math.min(1, Number(volume)));
      const playback = audio.play();
      if (playback && typeof playback.catch === 'function') playback.catch(() => {});
      return true;
    } catch { return false; }
  }
  const sound = item?.sound || donorPrize?.sound;
  if (!sound) return false;
  const soundType = {
    applause: 'aplausos',
    kiss: 'beso',
    arrival: 'vip',
    'queen-arrival': 'vip',
    coin: 'monedas',
    airhorn: 'bocina-dj',
    wow: 'wow',
  }[sound] || sound;
  return sonar(soundType, volume);
  const context = getCosmeticAudioContext();
  if (!context) return false;
  if (playOriginalShopSound(context, item.sound)) return true;
  if (context.state === 'suspended') {
    context.resume().then(() => {
      if (context.state === 'running') playCosmeticSound(item.id);
    }).catch(() => {});
    return true;
  }
  try {
    const tone = (frequency, offset, duration, wave = 'sine', volume = 0.16, endFrequency = frequency) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + offset;
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (endFrequency !== frequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.025);
    };
    const noise = (offset, duration, volume, lowpass = 4000, bandpass = 0) => {
      const length = Math.max(1, Math.floor(context.sampleRate * duration));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let index = 0; index < length; index++) samples[index] = (Math.random() * 2 - 1) * (1 - index / length * 0.48);
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      const start = context.currentTime + offset;
      source.buffer = buffer;
      filter.type = bandpass ? 'bandpass' : 'lowpass';
      filter.frequency.value = bandpass || lowpass;
      filter.Q.value = bandpass ? 0.8 : 0.55;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.008, duration * 0.14));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      source.start(start);
      source.stop(start + duration + 0.02);
    };
    const brass = (frequency, offset, duration, volume = 0.075) => {
      const start = context.currentTime + offset;
      const oscillator = context.createOscillator();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      oscillator.type = 'sawtooth';
      oscillator.frequency.setValueAtTime(frequency * 0.985, start);
      oscillator.frequency.exponentialRampToValueAtTime(frequency, start + Math.min(0.045, duration * 0.2));
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2600, start);
      filter.frequency.exponentialRampToValueAtTime(1250, start + duration);
      filter.Q.value = 0.8;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.025, duration * 0.15));
      gain.gain.setValueAtTime(volume * 0.72, start + duration * 0.58);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.025);
      tone(frequency * 2, offset, duration * 0.82, 'triangle', volume * 0.16, frequency * 2.015);
    };
    const metalHit = (frequency, offset, volume) => {
      tone(frequency, offset, 0.48, 'sine', volume, frequency * 0.985);
      tone(frequency * 2.72, offset, 0.24, 'sine', volume * 0.42, frequency * 2.35);
      tone(frequency * 5.18, offset, 0.13, 'triangle', volume * 0.2, frequency * 4.55);
      noise(offset, 0.035, volume * 0.18, 6500, 4700);
    };

    switch (item.sound) {
      case 'arrival':
        // Three original, rising brass-like notes: Do, Mi, Sol.
        [[261.63, 0], [329.63, 0.19], [392, 0.38]].forEach(([frequency, offset]) => {
          brass(frequency, offset, 0.31, 0.075);
        });
        break;
      case 'queen-arrival':
        // A distinct, brighter ceremonial fanfare: short rising Do-Mi-Sol notes.
        [[392, 0], [493.88, 0.16], [587.33, 0.32]].forEach(([frequency, offset]) => {
          brass(frequency, offset, 0.27, 0.095);
        });
        tone(783.99, 0.49, 0.34, 'triangle', 0.065, 783.99);
        break;
      case 'applause':
        // Three short applause bursts, each made from irregular, crisp claps.
        [0, 0.34, 0.68].forEach((burst, group) => {
          for (let index = 0; index < 7; index++) {
            const offset = burst + index * 0.047 + (Math.random() - 0.5) * 0.018;
            const duration = 0.035 + Math.random() * 0.035;
            const band = 1250 + Math.random() * 1500;
            noise(offset, duration, 0.11 + Math.random() * 0.045, 4200, band);
          }
        });
        break;
      case 'kiss':
        // A soft lip smack followed by a rising-and-falling voiced mwah glide.
        noise(0, 0.045, 0.12, 1900, 1150);
        noise(0.12, 0.035, 0.065, 2600, 1900);
        tone(470, 0.025, 0.16, 'triangle', 0.11, 1020);
        tone(1020, 0.13, 0.22, 'sine', 0.105, 285);
        break;
      case 'wow':
        // A broad, quick upward vocal-like sweep with a bright overtone.
        tone(185, 0, 0.48, 'sawtooth', 0.075, 740);
        tone(370, 0.035, 0.42, 'triangle', 0.085, 1120);
        tone(555, 0.09, 0.32, 'sine', 0.045, 1480);
        break;
      case 'coin':
        // Two bright inharmonic metallic clinks, descending like falling coins.
        metalHit(1510, 0, 0.105);
        metalHit(1120, 0.19, 0.12);
        break;
      case 'airhorn':
        // Two short, low, layered horn blasts with brassy harmonics.
        [0, 0.34].forEach((offset) => {
          brass(219.5, offset, 0.19, 0.13);
          brass(277.18, offset, 0.18, 0.105);
          noise(offset, 0.055, 0.04, 1300, 620);
        });
        break;
      default: return false;
    }
    return true;
  } catch { return false; }
}

function weekKeyFromTimestamp(timestamp) {
  const date = new Date(Number(timestamp));
  if (!Number.isFinite(date.getTime())) return '';
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
}

function normalizeEconomy(source) {
  if (!source || typeof source !== 'object') return ECONOMY_INITIAL_STATE;
  return {
    ...ECONOMY_INITIAL_STATE,
    ...source,
    wallets: source.wallets && typeof source.wallets === 'object' ? source.wallets : {},
    inventories: source.inventories && typeof source.inventories === 'object' ? source.inventories : {},
    equipped: source.equipped && typeof source.equipped === 'object' ? source.equipped : {},
    shopPrices: source.shopPrices && typeof source.shopPrices === 'object' ? source.shopPrices : {},
    shopRestrictions: Array.isArray(source.shopRestrictions) ? source.shopRestrictions : [],
    giftEvents: Array.isArray(source.giftEvents) ? source.giftEvents : [],
    giftThanks: Array.isArray(source.giftThanks) ? source.giftThanks : [],
  };
}

export function addEconomyEarnings(source, entries, timestamp) {
  const state = normalizeEconomy(source);
  const week = weekKeyFromTimestamp(timestamp);
  if (!week || !Array.isArray(entries) || !entries.length) return state;
  let wallets = state.wallets;
  entries.forEach((entry) => {
    const addr = String(entry?.addr || '');
    const amount = Math.floor(Number(entry?.amount) || 0);
    if (!addr || amount <= 0) return;
    if (wallets === state.wallets) wallets = { ...wallets };
    const previous = wallets[addr] || { balance: 0, totalEarned: 0, weeklyEarned: 0, week };
    const sameWeek = previous.week === week;
    wallets[addr] = {
      ...previous,
      balance: Math.max(0, Number(previous.balance) || 0) + amount,
      totalEarned: Math.max(0, Number(previous.totalEarned) || 0) + amount,
      weeklyEarned: (sameWeek ? Math.max(0, Number(previous.weeklyEarned) || 0) : 0) + amount,
      week,
    };
  });
  return wallets === state.wallets ? state : { ...state, wallets, week };
}

function appendGiftEvent(state, event) {
  return { ...state, giftEvents: [...(state.giftEvents || []), event].slice(-100) };
}

export function economyReducer(source, payload) {
  const state = normalizeEconomy(source);
  if (!payload) return state;

  if (payload.type === 'weeklyReset') {
    const week = weekKeyFromTimestamp(payload._ts);
    if (!week || week === state.week) return state;
    const wallets = Object.fromEntries(Object.entries(state.wallets).map(([addr, wallet]) => [addr, { ...wallet, weeklyEarned: 0, week }]));
    return { ...state, wallets, week };
  }

  const sender = String(payload._from || '');
  const target = String(payload.target || '');
  if (!sender) return state;

  if (payload.type === 'economyGiftThanks') {
    const giftId = String(payload.giftId || '');
    const gift = state.giftEvents.find((event) => event.id === giftId);
    if (!giftId || !target || !gift || gift.from !== target || sender === gift.from) return state;
    if (gift.kind === 'room' ? !!gift.target : gift.target !== sender) return state;
    if (state.giftThanks.some((entry) => entry.giftId === giftId && entry.from === sender)) return state;
    return { ...state, giftThanks: [...state.giftThanks, {
      id: `${giftId}:${sender}`, giftId, from: sender, target,
      name: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador', at: Number(payload._ts) || 0,
    }].slice(-200) };
  }

  if (payload.type === 'economyBuy') {
    const item = SHOP_ITEMS.find((entry) => entry.id === payload.itemId);
    if (!item || item.hiddenFromShop || item.adminOnly || isRestrictedEffect(item)
      || (state.shopRestrictions || []).includes(item.id)) return state;
    const wallet = state.wallets[sender] || { balance: 0, totalEarned: 0, weeklyEarned: 0, week: state.week };
    const sharedPrice = Number(state.shopPrices?.[item.id]);
    const price = Number.isSafeInteger(sharedPrice) && sharedPrice > 0 ? sharedPrice : item.price;
    if ((Number(wallet.balance) || 0) < price) return state;
    const inventory = { ...(state.inventories[sender] || {}) };
    inventory[item.id] = (Number(inventory[item.id]) || 0) + 1;
    const equipped = item.apply
      ? { ...state.equipped, [sender]: { ...(state.equipped[sender] || {}), [item.apply]: item.id } }
      : state.equipped;
    return {
      ...state,
      wallets: { ...state.wallets, [sender]: { ...wallet, balance: (Number(wallet.balance) || 0) - price } },
      inventories: { ...state.inventories, [sender]: inventory },
      equipped,
    };
  }

  if (payload.type === 'economyUseSticker' || payload.type === 'radioStickerSend') {
    const itemId = String(payload.itemId || payload.stickerId || '');
    const item = SHOP_ITEMS.find((entry) => entry.id === itemId && entry.category === 'sticker');
    const inventory = state.inventories[sender] || {};
    const count = Number(inventory[item?.id]) || 0;
    if (!item || count < 1) return state;
    // Store-bought stickers are permanent: sending one does not consume its inventory entry.
    return state;
  }

  if (payload.type === 'economyEquip') {
    const item = SHOP_ITEMS.find((entry) => entry.id === payload.itemId);
    const inventory = state.inventories[sender] || {};
    if (!item?.apply || item.hiddenFromShop || item.adminOnly || isRestrictedEffect(item) || (Number(inventory[item.id]) || 0) < 1) return state;
    const current = state.equipped[sender] || {};
    if (current[item.apply] === item.id) return state;
    return { ...state, equipped: { ...state.equipped, [sender]: { ...current, [item.apply]: item.id } } };
  }

  if (payload.type === 'economyUnequip') {
    const slot = String(payload.slot || '');
    if (!['nick', 'frame', 'badge', 'background', 'emoji', 'sound'].includes(slot) || !state.equipped[sender]?.[slot]) return state;
    const current = { ...state.equipped[sender] };
    delete current[slot];
    return { ...state, equipped: { ...state.equipped, [sender]: current } };
  }

  if (payload.type === 'economyGiftPoints') {
    const amount = Math.floor(Number(payload.amount));
    if (!target || target === sender || !Number.isSafeInteger(amount) || amount < 1) return state;
    const sourceWallet = state.wallets[sender] || { balance: 0, totalEarned: 0, weeklyEarned: 0, week: state.week };
    if ((Number(sourceWallet.balance) || 0) < amount) return state;
    const targetWallet = state.wallets[target] || { balance: 0, totalEarned: 0, weeklyEarned: 0, week: state.week };
    const at = Number(payload._ts) || 0;
    const event = { id: `${sender}:${at}:points:${target}`, kind: 'points', from: sender, target, amount, at, fromName: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador' };
    return {
      ...state,
      wallets: {
        ...state.wallets,
        [sender]: { ...sourceWallet, balance: (Number(sourceWallet.balance) || 0) - amount },
        [target]: { ...targetWallet, balance: (Number(targetWallet.balance) || 0) + amount },
      },
      giftEvents: [...state.giftEvents, event].slice(-100),
    };
  }

  if (payload.type === 'economyGiftObject') {
    const item = SHOP_ITEMS.find((entry) => entry.id === payload.itemId);
    if (!item || item.hiddenFromShop || item.adminOnly || item.id === 'nick-arcoiris-vivo' || !target || target === sender) return state;
    const sourceInventory = state.inventories[sender] || {};
    const count = Number(sourceInventory[item.id]) || 0;
    if (count < 1) return state;
    const targetInventory = state.inventories[target] || {};
    const at = Number(payload._ts) || 0;
    const event = { id: `${sender}:${at}:object:${target}:${item.id}`, kind: 'object', from: sender, target, itemId: item.id, itemName: item.name, emoji: item.emoji, at, fromName: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador' };
    return {
      ...state,
      inventories: {
        ...state.inventories,
        [sender]: { ...sourceInventory, [item.id]: count - 1 },
        [target]: { ...targetInventory, [item.id]: (Number(targetInventory[item.id]) || 0) + 1 },
      },
      giftEvents: [...state.giftEvents, event].slice(-100),
    };
  }

  if (payload.type === 'economyRoomGift') {
    const item = SHOP_ITEMS.find((entry) => entry.id === payload.itemId && entry.roomGift);
    const inventory = state.inventories[sender] || {};
    const count = Number(inventory[item?.id]) || 0;
    if (!item || count < 1 || !Number.isFinite(Number(payload._ts))) return state;
    const at = Number(payload._ts);
    const id = `${sender}:${at}`;
    const event = { id, kind: 'room', from: sender, target: '', itemId: item.id, itemName: item.name, emoji: item.emoji, at, fromName: String(payload.name || 'Jugador').trim().slice(0, 40) || 'Jugador' };
    return {
      ...state,
      inventories: { ...state.inventories, [sender]: { ...inventory, [item.id]: count - 1 } },
      roomGift: { id, itemId: item.id, name: item.name, emoji: item.emoji, from: sender, fromName: event.fromName, at },
      giftEvents: [...state.giftEvents, event].slice(-100),
    };
  }
  return state;
}

const STORE_CATEGORIES = [
  { id: 'nick', label: 'NICK', icon: '✦' },
  { id: 'profile', label: 'PERFIL', icon: '◉' },
  { id: 'chat', label: 'CHAT', icon: '✉' },
  { id: 'sound', label: 'SONIDOS', icon: '♫' },
];

function ProductArt({ item, sticker = false }) {
  return html`<span class=${`${sticker ? 'chat-sticker-art' : 'shop-new-art'} shop-art-${item.art || 'sparkle'}`} aria-hidden="true">
    <span class="shop-new-art-symbol">${item.stickerEmoji || item.emoji || '✦'}</span>
  </span>`;
}

function ShopItemTryPreview({ item }) {
  if (item.storeCategory === 'nick') return html`<section class=${`shop-try-preview shop-live-demo shop-live-demo-nick shop-live-demo-${item.id}`} aria-label=${`Vista real del nick ${item.name}`}>
    <span class="shop-try-kicker">EFECTO REAL EN EL NOMBRE</span>
    <div class="shop-live-name-wrap">
      <strong class=${`shop-live-name nick-efecto shop-live-name-${item.id}`}>TuNick${item.id === 'v2-nick-corona-chiquita' && html`<span class="shop-live-crown" aria-hidden="true">👑</span>`}</strong>
      ${['v2-nick-fuego', 'v2-nick-corazones', 'v2-nick-hielo', 'v2-nick-galaxia'].includes(item.id) && html`<span class=${`shop-live-particles shop-live-particles-${item.id}`} aria-hidden="true">
        ${Array.from({ length: 4 }, (_, index) => html`<i key=${index}>${item.id === 'v2-nick-fuego' ? '🔥' : item.id === 'v2-nick-corazones' ? '💗' : item.id === 'v2-nick-hielo' ? '❄' : '✦'}</i>`)}
      </span>`}
    </div>
    <span class="shop-try-note">Así se verá tu nombre en el chat.</span>
  </section>`;
  if (item.storeCategory === 'profile') return html`<section class=${`shop-try-preview shop-live-demo shop-live-demo-profile shop-live-profile-${item.id} ${item.id}`} aria-label=${`Vista real del efecto de perfil ${item.name}`}>
    <span class="shop-try-kicker">VISTA REAL DEL PERFIL</span>
    <div class="shop-demo-profile-card">
      <span class="shop-demo-avatar">T</span>
      <strong>TuNick</strong>
      <small>Perfil de ejemplo</small>
    </div>
  </section>`;
  if (item.storeCategory === 'chat') return html`<section class="shop-try-preview shop-live-demo shop-live-demo-chat" aria-label="Vista real del sticker en el chat">
    <span class="shop-try-kicker">STICKER ANIMADO EN EL CHAT</span>
    <${StickerDisplay} stickerId=${item.id} />
  </section>`;
  return html`<section class=${`shop-try-preview shop-live-demo shop-live-demo-sound shop-sound-demo-${item.sound}`} aria-label=${`Vista del sonido original ${item.name}`}>
    <span class="shop-try-kicker">SONIDO ORIGINAL · ${item.name.toUpperCase()}</span>
    <span class=${`shop-sound-demo shop-sound-demo-${item.sound}`} aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
    <span class="shop-try-note">Prueba el sonido original con el botón de abajo.</span>
  </section>`;
}

function ShopOwnNickPreview({ item, name, nickStyle }) {
  return html`<section class="shop-try-preview shop-live-demo shop-live-demo-nick shop-live-demo-own" aria-label=${`Vista previa de ${item.name} con tu nick`}>
    <span class="shop-try-kicker">ASÍ SE VE TU NICK</span>
    <div class="shop-live-name-wrap">
      <strong class=${`shop-live-name nick-efecto shop-live-name-${item.id}`} style=${nickStyle}>${name || 'TuNick'}</strong>
    </div>
    <span class="shop-try-note">Vista temporal · 30 segundos</span>
  </section>`;
}

export function ShopProductArtwork({ item }) {
  if (!item) return null;
  return html`<${ProductArt} item=${item} />`;
}

export function RoomGiftArtwork({ itemId, emoji = '🎁' }) {
  const item = SHOP_ITEMS.find((entry) => entry.id === itemId);
  return item ? html`<span class="room-gift-css-art"><${ShopProductArtwork} item=${item} /></span>`
    : html`<span class="room-gift-emoji" aria-hidden="true">${emoji}</span>`;
}

function DonorPrizePreview({ item }) {
  if (!item) return null;
  if (item.categoria === 'marco') return html`<section class=${`shop-try-preview shop-live-demo donor-prize-preview shop-live-profile-${item.id} ${item.id}`} aria-label=${`Vista previa del premio ${item.nombre}`}>
    <span class="shop-try-kicker">PREMIO EXCLUSIVO PARA DONANTES</span>
    <div class="shop-demo-profile-card"><span class=${`shop-demo-avatar ${item.clase}`}>T</span><strong>TuNick</strong><small>${item.nombre}</small></div>
  </section>`;
  if (item.categoria === 'sonido') return html`<section class="shop-try-preview shop-live-demo donor-prize-preview" aria-label=${`Vista previa del premio ${item.nombre}`}>
    <span class="shop-try-kicker">PREMIO EXCLUSIVO PARA DONANTES</span>
    <span class="shop-sound-demo" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
    <button type="button" class="shop-sound-preview-button" onClick=${() => playCosmeticSound(item.id)}>▶ PROBAR SONIDO</button>
    <span class="shop-try-note">${item.nombre}</span>
  </section>`;
  return html`<section class=${`shop-try-preview shop-live-demo donor-prize-preview donor-prize-${item.id}`} aria-label=${`Vista previa del premio ${item.nombre}`}>
    <span class="shop-try-kicker">PREMIO EXCLUSIVO PARA DONANTES</span>
    <div class="shop-live-name-wrap">
      <strong class=${`shop-live-name nick-efecto donor-prize-name ${item.clase}`} style=${{ '--profile-nick-effect': item.clase }}>TuNick</strong>
      ${item.id === 'fuego-donante' && html`<span class="donor-prize-flames" aria-hidden="true">🔥 🔥 🔥</span>`}
      ${item.id === 'arcoiris-vivo' && html`<span class="donor-prize-hearts" aria-hidden="true">✦ ✧ ✦</span>`}
    </div>
    <span class="shop-try-note">${item.nombre} · efecto aplicado al nick</span>
  </section>`;
}

export function DonorPrizePortal({ claim, onChoose, onClose, adminPreview = false, previewItems = [], previewOnly = false, onAdminChoose }) {
  const [selectedItemId, setSelectedItemId] = useState('');
  const [choicePending, setChoicePending] = useState(false);
  const items = adminPreview
    ? (Array.isArray(previewItems) ? previewItems : []).map((id) => PREMIOS_DONANTES.find((item) => item.id === id)).filter(Boolean)
    : (claim?.items || []).map((id) => PREMIOS_DONANTES.find((item) => item.id === id)).filter(Boolean);
  if (adminPreview ? !items.length : (!claim || claim.status !== 'open' || !claim.key || !claim.openedBy)) return null;
  const selectedItem = items.find((item) => item.id === selectedItemId) || null;
  const confirmChoice = () => {
    if (!selectedItem || choicePending || previewOnly) return;
    setChoicePending(true);
    if (adminPreview) onAdminChoose?.(selectedItem.id);
    else onChoose?.(selectedItem.id);
  };
  return html`<div class="shop-donor-claim-backdrop" role="presentation">
    <section class=${`shop-donor-claim-dialog ${adminPreview ? 'shop-donor-admin-preview' : ''}`} role="dialog" aria-modal="true" aria-labelledby="donor-claim-title">
      <span class="shop-try-kicker">TIENDA INDEPENDIENTE DE DONANTES${adminPreview ? ' · VISTA ADMIN' : ''}</span>
      <h3 id="donor-claim-title">${adminPreview ? 'Vista previa de premios' : 'Elige tu premio'}</h3>
      <p>${adminPreview ? 'Vista administrativa: prueba los efectos disponibles. Esta vista no canjea premios ni modifica ningún perfil.' : 'Prueba los efectos y elige uno; la elección es definitiva y, al cerrar esta ventana, no podrás volver a entrar.'}</p>
      <div class="shop-donor-claim-grid">${items.map((item) => html`<article class=${`shop-donor-claim-item ${selectedItemId === item.id ? 'is-selected' : ''}`} key=${item.id}>
        <${DonorPrizePreview} item=${item} />
        <strong>${item.nombre}</strong>
        <button type="button" class="shop-product-action" aria-pressed=${selectedItemId === item.id} disabled=${choicePending} onClick=${() => setSelectedItemId(item.id)}>${selectedItemId === item.id ? 'PREMIO SELECCIONADO' : 'VER Y SELECCIONAR'}</button>
      </article>`)}</div>
      ${selectedItem && html`<section class="shop-donor-choice-confirm" role="group" aria-label="${previewOnly ? 'Vista previa del premio' : 'Confirmar premio seleccionado'}">
        <strong>${previewOnly ? 'Vista previa administrativa' : adminPreview ? 'Vista de administrador' : 'Confirma tu premio'}</strong>
        <span>${previewOnly
          ? `«${selectedItem.nombre}» no está activo para canje. Esta vista no otorga ni modifica premios.`
          : adminPreview
            ? `Otorgar «${selectedItem.nombre}» a tu perfil.`
            : `Elegiste «${selectedItem.nombre}». Al confirmar, la elección será definitiva: la clave se consume y no podrás cambiar el premio ni volver a entrar.`}</span>
        <div>
          <button type="button" class="shop-donor-choice-cancel" disabled=${choicePending} onClick=${() => setSelectedItemId('')}>VOLVER A ELEGIR</button>
          ${!previewOnly && html`<button type="button" class="shop-donor-choice-confirm-button" disabled=${choicePending} onClick=${confirmChoice}>${choicePending ? 'APLICANDO…' : adminPreview ? 'CONFIRMAR Y OTORGAR' : 'CONFIRMAR ELECCIÓN'}</button>`}
        </div>
      </section>`}
      <button type="button" class="shop-admin-flag" disabled=${choicePending} onClick=${onClose}>${adminPreview ? 'CERRAR VISTA PREVIA' : 'SALIR Y CERRAR ESTE ACCESO'}</button>
    </section>
  </div>`;
}

export function ShopPanel({ addr, wallet, inventory = {}, equipped = {}, canManage = false,
  canUseDjSound = false, prices = {}, restrictions = [], donationPrizeCatalog = [], donationClaim = null,
  donationCodeNotice = '', generatedDonationCode = '', onCopyDonationCode, canSetPrices = false, canPreviewDonorShop = false, onPreviewDonorShop,
  onSetPrice, onSetRestriction, onSetDonationPrize,
  onCreateDonationKey, onRedeemDonationKey, onChooseDonationPrize, onCloseDonationClaim,
  onBuy, onEquip, onUnequip, onTryPreview, previewItemId = '', previewName = 'TuNick', previewNameStyle = {}, notice = '' }) {
  const [category, setCategory] = useState('nick');
  const [previewItem, setPreviewItem] = useState(null);
  const [priceDrafts, setPriceDrafts] = useState({});
  const [donationCodeDraft, setDonationCodeDraft] = useState('');
  const [chatPreview, setChatPreview] = useState(null);
  const [chatPreviewNow, setChatPreviewNow] = useState(Date.now());
  const [ownNickPreview, setOwnNickPreview] = useState(null);
  useEffect(() => {
    if (!ownNickPreview?.expiresAt) return undefined;
    const timer = window.setTimeout(() => setOwnNickPreview((current) => (
      current?.expiresAt === ownNickPreview.expiresAt ? null : current
    )), Math.max(0, ownNickPreview.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [ownNickPreview?.expiresAt]);
  useEffect(() => {
    if (!chatPreview) return undefined;
    const updatePreviewTime = () => {
      const currentTime = Date.now();
      if (currentTime >= chatPreview.expiresAt) {
        setChatPreview(null);
        return;
      }
      setChatPreviewNow(currentTime);
    };
    updatePreviewTime();
    const timer = window.setInterval(updatePreviewTime, 250);
    return () => window.clearInterval(timer);
  }, [chatPreview?.expiresAt]);
  const balance = Math.max(0, Number(wallet?.balance) || 0);
  const priceFor = (item) => {
    const value = Number(prices?.[item.id]);
    return Number.isSafeInteger(value) && value > 0 ? value : item.price;
  };
  const visibleItems = SHOP_ITEMS.filter((item) => !item.hiddenFromShop && !item.adminOnly && !isRestrictedEffect(item)
    && !(restrictions || []).includes(item.id) && !(donationPrizeCatalog || []).includes(item.id)
    && item.storeCategory === category && (!item.djOnly || canUseDjSound))
    .slice().sort((a, b) => priceFor(a) - priceFor(b) || a.name.localeCompare(b.name));
  const priceItems = SHOP_ITEMS.filter((item) => !item.hiddenFromShop && !item.adminOnly && !isRestrictedEffect(item) && (!item.djOnly || canUseDjSound))
    .slice().sort((a, b) => priceFor(a) - priceFor(b) || a.name.localeCompare(b.name));
  const donorRewardItems = PREMIOS_DONANTES.filter((item) => (donationPrizeCatalog || []).includes(item.id));

  return html`<section class="economy-panel shop-panel shop-v2" aria-label="Tienda de cosméticos">
    <header class="shop-v2-heading"><span class="shop-v2-mark" aria-hidden="true">✦</span><div><strong>TIENDA</strong><small>Cosméticos originales · Saldo: <b>${balance} puntos</b></small></div></header>
    ${canSetPrices && html`<details class="shop-price-admin">
      <summary>ADMINISTRAR TIENDA Y PREMIOS</summary>
      <p>Precios, restricciones y premios por donación se comparten con la sala. Los códigos no son secretos: el historial de WebXDC es compartido.</p>
      <div class="shop-price-editor">
        ${priceItems.map((item) => {
          const currentPrice = priceFor(item);
          const draft = priceDrafts[item.id] == null ? String(currentPrice) : priceDrafts[item.id];
          const value = Number(draft);
          const valid = Number.isSafeInteger(value) && value >= 1 && value <= 100000;
          return html`<div class="shop-price-row" key=${item.id}>
            <span class="shop-admin-item-copy"><strong>${item.emoji} ${item.name}</strong><small>Actual: ${currentPrice} puntos</small>
              <span class="shop-admin-item-actions">
                <button type="button" class="shop-admin-flag" aria-pressed=${(restrictions || []).includes(item.id)} onClick=${() => onSetRestriction?.(item.id, !(restrictions || []).includes(item.id))}>${(restrictions || []).includes(item.id) ? 'QUITAR RESTRICCIÓN' : 'RESTRINGIR ARTÍCULO'}</button>

              </span>
            </span>
            <label aria-label=${`Nuevo precio para ${item.name}`}><input type="number" min="1" max="100000" step="1" value=${draft} onInput=${(event) => setPriceDrafts((current) => ({ ...current, [item.id]: event.currentTarget.value }))} /><small>🪙</small></label>
            <button type="button" class="economy-action" disabled=${!valid || value === currentPrice} onClick=${() => onSetPrice?.(item.id, value)}>GUARDAR</button>
          </div>`;
        })}
      </div>
      <section class="shop-donor-admin" aria-label="Premios disponibles para donantes">
        <strong>PREMIOS POR DONACIÓN · ${donorRewardItems.length} efectos</strong>
        <p>Estos premios viven en PREMIOS DONANTES, fuera del catálogo y de los precios de la tienda. Activa aquí los que quieras ofrecer; el donante los verá en la tienda independiente después de canjear su clave.</p>
        <div class="shop-donor-pool">
          ${PREMIOS_DONANTES.map((item) => html`<button type="button" class="shop-admin-flag shop-admin-donor-flag" aria-pressed=${(donationPrizeCatalog || []).includes(item.id)} onClick=${() => onSetDonationPrize?.(item.id, !(donationPrizeCatalog || []).includes(item.id))} key=${item.id}>${(donationPrizeCatalog || []).includes(item.id) ? '✓ ' : ''}${item.nombre}</button>`)}
        </div>
        ${donationCodeNotice && html`<div class="shop-donor-code-result" role="status">${donationCodeNotice}</div>`}
        <small>La clave abre una selección única del efecto; las opciones no se venden ni se muestran en las categorías de compra.</small>
      </section>
    </details>`}
    <section class="shop-donor-entry" aria-label="Canjear premio por donación">
      <strong>TIENDA DE DONANTES · ACCESO CON CLAVE</strong>
      <span>Los premios están en un catálogo independiente y no aparecen en la tienda general. Canjea tu clave para abrirlo, probar los efectos y elegir uno.</span>
      ${canSetPrices && html`<div class="shop-donor-admin-preview-access">
        <button type="button" class="economy-action" disabled=${!donorRewardItems.length} onClick=${() => onCreateDonationKey?.(donorRewardItems.map((item) => item.id))}>GENERAR CLAVE DE UN SOLO CANJE</button>
        <small>La clave dará acceso a los premios activados desde «Administrar tienda y premios».</small>
      </div>`}
      ${canPreviewDonorShop && html`<div class="shop-donor-admin-preview-access">
        <button type="button" class="economy-action" onClick=${() => onPreviewDonorShop?.()}>ABRIR VISTA ADMIN · SIN CÓDIGO</button>
        <small>${donorRewardItems.length ? 'Permite revisar los premios activos sin canjearlos ni aplicarlos a un perfil.' : 'Activa primero al menos un premio para donantes en «Administrar tienda y premios».'}</small>
      </div>`}
      ${canSetPrices && generatedDonationCode && html`<div class="donation-code-copy-row"><code aria-label="Código de un solo canje">${generatedDonationCode}</code><button type="button" class="donation-code-copy-button" onClick=${() => onCopyDonationCode?.(generatedDonationCode)}>COPIAR CLAVE</button></div>`}
      ${donationClaim?.status === 'chosen' ? html`<span>Ya elegiste ${SHOP_ITEMS.find((item) => item.id === donationClaim.itemId)?.name || 'tu premio'}. Esta elección es definitiva.</span>`
        : donationClaim?.status === 'closed' ? html`<span>Este acceso ya se cerró y no puede volver a abrirse.</span>`
          : html`<form onSubmit=${(event) => { event.preventDefault(); if (!donationCodeDraft.trim()) return; onRedeemDonationKey?.(donationCodeDraft.trim().toUpperCase()); setDonationCodeDraft(''); }}>
            <input type="text" maxlength="24" autocomplete="off" value=${donationCodeDraft} placeholder="Escribe tu clave" aria-label="Clave de premio por donación" onInput=${(event) => setDonationCodeDraft(event.currentTarget.value.toUpperCase())} />
            <button type="submit" disabled=${!donationCodeDraft.trim() || !addr}>CANJEAR</button>
          </form>`}
      ${donationCodeNotice && !donationClaim?.status && html`<span role="status">${donationCodeNotice}</span>`}
    </section>
    <div class="shop-category-tabs" role="tablist" aria-label="Categorías de la tienda">
      ${STORE_CATEGORIES.map((item) => html`<button type="button" role="tab" class=${`shop-category-tab ${category === item.id ? 'is-active' : ''}`} aria-selected=${category === item.id} onClick=${() => setCategory(item.id)} key=${item.id}><span aria-hidden="true">${item.icon}</span>${item.label}</button>`)}
    </div>
    <div class="shop-category-caption"><strong>${STORE_CATEGORIES.find((item) => item.id === category)?.label}</strong><span>${visibleItems.length} artículos · ordenados por precio</span></div>
    <div class="shop-product-grid shop-v2-grid">
      ${visibleItems.map((item) => {
        const owned = Math.max(0, Number(inventory[item.id]) || 0);
        const isEquipped = !!item.apply && equipped[item.apply] === item.id;
        const price = priceFor(item);
        return html`<article class=${`shop-product shop-v2-product ${item.storeCategory === 'chat' ? 'is-sticker' : ''} ${isEquipped ? 'is-equipped' : ''}`} key=${item.id}>
          <button type="button" class="shop-product-preview-trigger" aria-label=${`Vista real del efecto: ${item.name}`} onClick=${() => setPreviewItem(item)}>
            ${(previewItemId === item.id || (ownNickPreview?.itemId === item.id && ownNickPreview.expiresAt > Date.now())) && item.storeCategory === 'nick'
              ? html`<${ShopOwnNickPreview} item=${item} name=${previewName} nickStyle=${previewNameStyle} />`
              : html`<${ShopItemTryPreview} item=${item} />`}
          </button>
          <strong class="shop-product-name">${item.name}</strong>
          <span class="shop-product-description">${item.description}</span>
          <span class="shop-product-price">${price} puntos</span>
          ${canManage ? !owned
            ? html`<button type="button" class="shop-product-action" disabled=${balance < price} onClick=${() => onBuy?.(item.id)}>${balance < price ? 'FALTAN MONEDAS' : 'COMPRAR · EQUIPAR'}</button>`
            : item.category === 'sticker'
              ? html`<span class="shop-product-owned">EN TU CHAT · ×${owned}</span>`
              : isEquipped
                ? html`<button type="button" class="shop-product-action is-equipped-button" onClick=${() => onUnequip?.(item.apply)}>✓ EQUIPADO</button>`
                : html`<button type="button" class="shop-product-action" onClick=${() => onEquip?.(item.id)}>EQUIPAR · ×${owned}</button>`
            : html`<span class="shop-product-owned">${owned ? `Tienes ×${owned}` : 'Vista previa'}</span>`}
          ${item.storeCategory === 'nick' || item.storeCategory === 'profile' || item.category === 'sticker' ? html`<button type="button" class="shop-preview-own-button" onClick=${() => {
            if (item.category === 'sticker') {
              const expiresAt = Date.now() + 30_000;
              setChatPreview({ itemId: item.id, expiresAt });
              setChatPreviewNow(Date.now());
            } else {
              setOwnNickPreview({ itemId: item.id, expiresAt: Date.now() + 30_000 });
              onTryPreview?.(item.id);
            }
          }}>${item.category === 'sticker' ? 'PROBAR EN EL CHAT · 30 S' : item.storeCategory === 'nick' ? 'PROBAR CON MI NICK · 30 S' : 'PROBAR EN MI PERFIL · 30 S'}</button>` : null}
          ${previewItemId === item.id && item.storeCategory === 'profile' && html`<div class=${`shop-my-effect-preview shop-live-profile-${item.id} ${item.id}`} role="status"><span>VISTA EN TU PERFIL</span><div class="shop-demo-profile-card"><span class="shop-demo-avatar">${Array.from(String(previewName || 'T'))[0]?.toUpperCase() || 'T'}</span><strong style=${previewNameStyle}>${previewName || 'TuNick'}</strong><small>Vista temporal · 30 segundos</small></div></div>`}
          ${chatPreview?.itemId === item.id && item.category === 'sticker' && html`<div class="shop-my-effect-preview shop-chat-test-preview" role="status"><span>VISTA EN EL CHAT · ${Math.ceil(Math.max(0, chatPreview.expiresAt - chatPreviewNow) / 1000)} S</span><${StickerDisplay} stickerId=${item.id} /><small>Prueba local de 30 segundos; no se envía a la sala.</small></div>`}
          ${item.category === 'sound' && html`<button type="button" class="shop-sound-preview-button shop-v2-sound-test" onClick=${() => playCosmeticSound(item.id)}>▶ PROBAR SONIDO</button>`}
        </article>`;
      })}
    </div>
    ${visibleItems.length === 0 && html`<p class="shop-empty-category">No hay artículos disponibles en esta categoría.</p>`}
    ${canManage && html`<span class="economy-notice" role="status">${notice}</span>`}
    ${donationClaim?.status === 'open' && !!donationClaim.key && !!donationClaim.openedBy && html`
      <div class="shop-donor-claim-backdrop" role="presentation">
        <section class="shop-donor-claim-dialog" role="dialog" aria-modal="true" aria-labelledby="donor-claim-title">
          <span class="shop-try-kicker">PREMIO DE AGRADECIMIENTO</span>
          <h3 id="donor-claim-title">Elige un efecto</h3>
          <p>Prueba los efectos y selecciona uno. La elección es definitiva; al salir no podrás volver a abrir este acceso.</p>
          <div class="shop-donor-claim-grid">${(donationClaim.items || []).map((itemId) => {
            const item = PREMIOS_DONANTES.find((entry) => entry.id === itemId);
            if (!item) return null;
            return html`<article class="shop-donor-claim-item" key=${item.id}><${DonorPrizePreview} item=${item} /><strong>${item.nombre}</strong><button type="button" class="shop-product-action" onClick=${() => onChooseDonationPrize?.(item.id)}>ELEGIR ESTE EFECTO</button></article>`;
          })}</div>
          <button type="button" class="shop-admin-flag" onClick=${() => onCloseDonationClaim?.()}>SALIR Y CERRAR ESTE ACCESO</button>
        </section>
      </div>
    `}
    ${previewItem && html`
      <div class="shop-gift-preview-backdrop" role="presentation" onClick=${() => setPreviewItem(null)}>
        <section class="shop-gift-preview-dialog shop-v2-preview" role="dialog" aria-modal="true" aria-label=${`Vista previa: ${previewItem.name}`} onClick=${(event) => event.stopPropagation()}>
          <button type="button" class="shop-gift-preview-close" aria-label="Cerrar vista previa" onClick=${() => setPreviewItem(null)}>×</button>
          <${ShopItemTryPreview} item=${previewItem} />
          ${(previewItem.storeCategory === 'nick' || previewItem.storeCategory === 'profile') && html`<button type="button" class="shop-preview-own-button" onClick=${() => onTryPreview?.(previewItem.id)}>${previewItem.storeCategory === 'nick' ? 'PROBAR CON MI NICK · 30 S' : 'PROBAR EN MI PERFIL · 30 S'}</button>`}
          ${previewItem.category === 'sound' && html`<button type="button" class="shop-sound-preview-button" onClick=${() => playCosmeticSound(previewItem.id)}>▶ PROBAR SONIDO</button>`}
          <h3>${previewItem.name}</h3><p>${previewItem.description}</p>
          <strong>🪙 ${priceFor(previewItem)} puntos</strong>
          <button type="button" class="shop-gift-preview-return" onClick=${() => setPreviewItem(null)}>VOLVER A LA TIENDA</button>
        </section>
      </div>
    `}
  </section>`;
}

export function StickerDisplay({ stickerId }) {
  const item = SHOP_ITEMS.find((entry) => entry.id === stickerId && entry.category === 'sticker');
  if (!item) return null;
  return html`<span class=${`chat-sticker chat-sticker-${item.id} ${item.art || ''}`} role="img" aria-label=${item.name}>
    <span class="chat-sticker-spark" aria-hidden="true">✦</span>
    <${ProductArt} item=${item} sticker=${true} />
    <strong>${item.stickerText || item.name}</strong>
  </span>`;
}

export function StickerPicker({ inventory = {}, bonusUses = {}, onSelect, label = 'STICKERS' }) {
  const [open, setOpen] = useState(false);
  const owned = SHOP_ITEMS.filter((item) => item.category === 'sticker'
    && (Number(inventory[item.id]) > 0 || Number(bonusUses[item.id]) > 0));
  if (!owned.length) return null;
  return html`<div class="sticker-picker">
    <button type="button" class="sticker-picker-toggle" aria-expanded=${open} onClick=${() => setOpen((value) => !value)}>${label} · ${owned.length}</button>
    ${open && html`<div class="sticker-picker-list" role="group" aria-label="Stickers disponibles">
      ${owned.map((item) => html`<button type="button" class="sticker-picker-option" onClick=${() => { onSelect?.(item.id); setOpen(false); }} key=${item.id}>
        <${StickerDisplay} stickerId=${item.id} /><small>${Number(inventory[item.id]) > 0
          ? `∞${Number(bonusUses[item.id]) > 0 ? ` · ${Number(bonusUses[item.id])} usos Radio` : ''}`
          : `RADIO · ${Number(bonusUses[item.id]) || 0} ${Number(bonusUses[item.id]) === 1 ? 'uso restante' : 'usos restantes'}`}</small>
      </button>`)}
    </div>`}
  </div>`;
}

export function OwnedItemsPanel({ addr, inventory = {}, equipped = {}, giftEvents = [], canManage = false,
  radioAccessories = [], radioAccessoryOwnerId = '', onAddRadioAccessory, onEquip, onUnequip }) {
  const [radioAccessoryNotice, setRadioAccessoryNotice] = useState('');
  const [pendingRadioAccessoryId, setPendingRadioAccessoryId] = useState('');
  useEffect(() => {
    if (!pendingRadioAccessoryId) return undefined;
    const ownerId = radioAccessoryOwnerId || addr;
    const added = (Array.isArray(radioAccessories) ? radioAccessories : []).some((accessory) => (
      accessory.sourceOwnerId === ownerId && accessory.sourceItemId === pendingRadioAccessoryId
    ));
    if (added) {
      const item = SHOP_ITEMS.find((entry) => entry.id === pendingRadioAccessoryId);
      setRadioAccessoryNotice(`«${item?.name || 'El artículo'}» se agregó a los accesorios de Radio.`);
      setPendingRadioAccessoryId('');
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setPendingRadioAccessoryId((current) => {
        if (current !== pendingRadioAccessoryId) return current;
        setRadioAccessoryNotice('La sala todavía no confirmó el agregado. Revisa tu conexión e inténtalo de nuevo.');
        return '';
      });
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [pendingRadioAccessoryId, radioAccessories, radioAccessoryOwnerId, addr]);
  const received = {};
  (Array.isArray(giftEvents) ? giftEvents : []).forEach((event) => {
    if (event.kind === 'object' && event.target === addr && event.itemId) received[event.itemId] = (Number(received[event.itemId]) || 0) + 1;
  });
  const owned = SHOP_ITEMS.filter((item) => !item.hiddenFromShop && item.category !== 'pack'
    && ((Number(inventory[item.id]) || 0) > 0 || (Number(received[item.id]) || 0) > 0));
  return html`<details class="economy-panel owned-items-panel">
    <summary class="profile-color-toggle owned-items-summary">
      <span>EFECTOS Y STICKERS ADQUIRIDOS</span>
      <span class="profile-color-current">${owned.length} artículos</span>
      <span class="profile-color-chevron owned-items-chevron" aria-hidden="true">⌄</span>
    </summary>
    ${owned.length ? html`<div class="owned-item-grid">${owned.map((item) => {
      const quantity = Math.max(0, Number(inventory[item.id]) || 0);
      const receivedCount = Number(received[item.id]) || 0;
      const isEquipped = !!item.apply && equipped[item.apply] === item.id;
      const canAddToRadio = !!item.apply && ['nick', 'frame', 'background', 'badge', 'sound'].includes(item.apply) && quantity > 0;
      const isRadioAccessory = canAddToRadio && radioAccessories.some((accessory) => (
        accessory.sourceOwnerId === (radioAccessoryOwnerId || addr) && accessory.sourceItemId === item.id
      ));
      return html`<article class="owned-item-card" key=${item.id}><span class="owned-item-icon" aria-hidden="true">${item.emoji}</span><strong>${item.name}</strong><span class="owned-item-quantity">${quantity > 0 ? `Tiene ×${quantity}` : 'Recibido'}</span>${receivedCount > 0 && html`<small>Recibidos ×${receivedCount}</small>`}${isEquipped && html`<small class="owned-item-equipped">EQUIPADO</small>`}${canManage && item.apply && (isEquipped ? html`<button type="button" class="owned-item-action is-equipped" onClick=${() => onUnequip?.(item.apply)}>QUITAR EFECTO</button>` : html`<button type="button" class="owned-item-action" onClick=${() => onEquip?.(item.id)}>APLICAR AL PERFIL</button>`)}${canManage && canAddToRadio && html`<button type="button" class=${`owned-item-action ${isRadioAccessory ? 'is-equipped' : ''}`} disabled=${isRadioAccessory || pendingRadioAccessoryId === item.id} onClick=${() => { if (isRadioAccessory || pendingRadioAccessoryId === item.id) return; setPendingRadioAccessoryId(item.id); setRadioAccessoryNotice(`Enviando «${item.name}» a los accesorios de Radio…`); const sent = onAddRadioAccessory?.(item.id); if (sent === false) { setPendingRadioAccessoryId(''); setRadioAccessoryNotice('No se pudo añadir. Comprueba que conservas el artículo y vuelve a intentarlo.'); } }}>${isRadioAccessory ? 'AÑADIDO A RADIO' : pendingRadioAccessoryId === item.id ? 'ENVIANDO…' : item.apply === 'sound' ? 'AÑADIR SONIDO A RADIO' : 'AÑADIR A RADIO'}</button>`}</article>`;
    })}</div>` : html`<p class="owned-items-empty">Todavía no tiene artículos de la tienda.</p>`}
    ${radioAccessoryNotice && html`<span class="economy-notice" role="status">${radioAccessoryNotice}</span>`}
  </details>`;
}
