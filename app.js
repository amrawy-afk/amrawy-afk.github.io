(() => {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DEFAULT_TITLE = 'ASHPANE';
  const ORIGINAL_TAGLINE = 'if it feels familiar, leave.';
  const SHIFTED_TAGLINE = 'you stayed too long.';

  /* =========================================================
     1. PROCEDURAL WEB AUDIO (STRICTLY OPT-IN)
     ========================================================= */
  const soundToggleBtn = document.getElementById('sound-toggle');
  let audioCtx = null;
  let masterGain = null;
  let soundEnabled = false;
  let lastScrapeTime = 0;

  function initAudio() {
    if (audioCtx) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    audioCtx = new AudioContextClass();
    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    masterGain.connect(audioCtx.destination);

    const bufferSize = audioCtx.sampleRate * 3;
    const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 2.4;
    }

    const noiseSource = audioCtx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const lowpass = audioCtx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(195, audioCtx.currentTime);

    const roomGain = audioCtx.createGain();
    roomGain.gain.setValueAtTime(0.16, audioCtx.currentTime);

    noiseSource.connect(lowpass);
    lowpass.connect(roomGain);
    roomGain.connect(masterGain);
    noiseSource.start();

    const humOsc = audioCtx.createOscillator();
    humOsc.type = 'sine';
    humOsc.frequency.setValueAtTime(58, audioCtx.currentTime);
    const humGain = audioCtx.createGain();
    humGain.gain.setValueAtTime(0.02, audioCtx.currentTime);
    humOsc.connect(humGain);
    humGain.connect(masterGain);
    humOsc.start();
  }

  function playTapeClick() {
    if (!soundEnabled || !audioCtx || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(130, now + 0.04);

    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  function playGlassWipe() {
    if (!soundEnabled || !audioCtx || audioCtx.state !== 'running') return;
    const nowMs = performance.now();
    if (nowMs - lastScrapeTime < 110) return;
    lastScrapeTime = nowMs;

    const now = audioCtx.currentTime;
    const dur = 0.07;
    const buffer = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * dur), audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }

    const src = audioCtx.createBufferSource();
    src.buffer = buffer;

    const bandpass = audioCtx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(1250 + Math.random() * 400, now);
    bandpass.Q.setValueAtTime(2.5, now);

    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.028, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bandpass);
    bandpass.connect(g);
    g.connect(masterGain);
    src.start(now);
  }

  if (soundToggleBtn) {
    soundToggleBtn.addEventListener('click', () => {
      initAudio();
      if (!audioCtx || !masterGain) return;

      soundEnabled = !soundEnabled;
      soundToggleBtn.setAttribute('aria-pressed', String(soundEnabled));
      soundToggleBtn.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';

      const now = audioCtx.currentTime;
      if (soundEnabled) {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.linearRampToValueAtTime(0.62, now + 0.35);
        playTapeClick();
      } else {
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      }
    });
  }

  /* =========================================================
     2. NOT A PASSENGER MEDIA SWITCHER
     ========================================================= */
  const trailerIframe = document.getElementById('trailer-embed');
  const cctvView = document.getElementById('cctv-view');
  const cctvImg = document.getElementById('cctv-img');
  const cctvLabel = document.getElementById('cctv-cam-label');
  const cctvTimestamp = document.getElementById('cctv-timestamp');
  const feedButtons = Array.from(document.querySelectorAll('.feed-btn'));

  const camFeeds = {
    cam1: {
      src: './assets/01_booth_04_shift_01.png',
      alt: 'Booth 04 at shift start',
      label: 'Booth 04',
      time: '1994-10-14 00:04'
    },
    cam2: {
      src: './assets/02_crt_id_check_and_cctv.png',
      alt: 'CRT transit ID verification screen',
      label: 'CRT Terminal',
      time: '1994-10-14 01:18'
    },
    cam3: {
      src: './assets/03_document_inspection.png',
      alt: 'Desk ticket and document inspection',
      label: 'Document Desk',
      time: '1994-10-14 02:37'
    },
    cam4: {
      src: './assets/04_shutter_jam_scare.png',
      alt: 'Jammed booth shutter window',
      label: 'Shutter Jam',
      time: '1994-10-14 04:51'
    }
  };

  let activeFeed = 'trailer';

  function selectFeed(feedId, silent) {
    if (feedId === activeFeed && !silent) return;
    const leavingTrailer = activeFeed === 'trailer' && feedId !== 'trailer';
    activeFeed = feedId;

    feedButtons.forEach((btn) => {
      const match = btn.dataset.feed === feedId;
      btn.classList.toggle('is-active', match);
      btn.setAttribute('aria-selected', String(match));
    });

    if (!silent) playTapeClick();

    if (feedId === 'trailer') {
      cctvView.hidden = true;
      trailerIframe.hidden = false;
      return;
    }

    const feed = camFeeds[feedId];
    if (!feed) return;

    if (leavingTrailer && trailerIframe.dataset.src) {
      trailerIframe.src = trailerIframe.dataset.src;
    }

    trailerIframe.hidden = true;
    cctvView.hidden = false;
    cctvImg.src = feed.src;
    cctvImg.alt = feed.alt;
    cctvLabel.textContent = feed.label;
    cctvTimestamp.textContent = feed.time;

    if (!reducedMotion && !silent) {
      cctvView.classList.remove('is-switching');
      void cctvView.offsetWidth;
      cctvView.classList.add('is-switching');
    }
  }

  feedButtons.forEach((btn) => {
    btn.addEventListener('click', () => selectFeed(btn.dataset.feed, false));
  });

  /* =========================================================
     3. INTERACTIVE ASH-COVERED GLASS PANE CANVAS
     ========================================================= */
  const ashStage = document.getElementById('ash-stage');
  const ashCanvas = document.getElementById('ash-canvas');
  const ashProgressEl = document.getElementById('ash-progress');
  const ashClearBtn = document.getElementById('ash-clear-btn');
  const ashResetBtn = document.getElementById('ash-reset-btn');

  if (ashStage && ashCanvas) {
    const ctx = ashCanvas.getContext('2d');
    const GRID_COLS = 24;
    const GRID_ROWS = 14;
    const clearedCells = new Uint8Array(GRID_COLS * GRID_ROWS);
    let clearedCount = 0;
    let isRevealed = false;
    let isDraggingTouch = false;
    let cssWidth = 0;
    let cssHeight = 0;

    function updateAshStatus() {
      const pct = Math.min(100, Math.round((clearedCount / (GRID_COLS * GRID_ROWS)) * 100));
      if (!isRevealed && pct >= 40) {
        isRevealed = true;
        ashStage.classList.add('is-revealed');
        if (ashProgressEl) ashProgressEl.textContent = 'The glass is clear';
      } else if (!isRevealed && pct > 0 && ashProgressEl) {
        ashProgressEl.textContent = `Cleared ${pct}%`;
      }
    }

    function paintAshLayer() {
      if (!ctx || cssWidth === 0 || cssHeight === 0) return;
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const grad = ctx.createRadialGradient(
        cssWidth * 0.5, cssHeight * 0.45, cssWidth * 0.05,
        cssWidth * 0.5, cssHeight * 0.5, cssWidth * 0.65
      );
      grad.addColorStop(0, '#161513');
      grad.addColorStop(0.68, '#0b0a09');
      grad.addColorStop(1, '#020202');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      const dustCount = Math.floor((cssWidth * cssHeight) / 300);
      for (let i = 0; i < dustCount; i++) {
        const x = Math.random() * cssWidth;
        const y = Math.random() * cssHeight;
        const size = Math.random() < 0.8 ? 1 : 2;
        const alpha = 0.03 + Math.random() * 0.09;
        ctx.fillStyle = `rgba(227, 223, 213, ${alpha.toFixed(3)})`;
        ctx.fillRect(x, y, size, size);
      }

      ctx.strokeStyle = 'rgba(227, 223, 213, 0.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        const sx = Math.random() * cssWidth;
        const sy = Math.random() * cssHeight;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (Math.random() - 0.5) * 180, sy + (Math.random() - 0.5) * 120);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(227, 223, 213, 0.72)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const titleSize = Math.max(18, Math.min(26, Math.floor(cssWidth * 0.036)));
      ctx.font = `italic ${titleSize}px "Times New Roman", Times, Georgia, serif`;
      ctx.fillText('wipe the glass', cssWidth / 2, cssHeight / 2);
    }

    function resizeCanvas() {
      const rect = ashStage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cssWidth = rect.width;
      cssHeight = rect.height;
      ashCanvas.width = Math.round(cssWidth * dpr);
      ashCanvas.height = Math.round(cssHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (isRevealed) {
        ctx.clearRect(0, 0, cssWidth, cssHeight);
      } else {
        clearedCells.fill(0);
        clearedCount = 0;
        paintAshLayer();
      }
    }

    function wipeAt(clientX, clientY, radius) {
      if (!ctx || cssWidth === 0 || cssHeight === 0) return;
      const rect = ashCanvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < -radius || y < -radius || x > cssWidth + radius || y > cssHeight + radius) return;

      ctx.globalCompositeOperation = 'destination-out';
      const brush = ctx.createRadialGradient(x, y, radius * 0.18, x, y, radius);
      brush.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
      brush.addColorStop(0.55, 'rgba(0, 0, 0, 0.45)');
      brush.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = brush;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      const minCol = Math.max(0, Math.floor(((x - radius * 0.7) / cssWidth) * GRID_COLS));
      const maxCol = Math.min(GRID_COLS - 1, Math.floor(((x + radius * 0.7) / cssWidth) * GRID_COLS));
      const minRow = Math.max(0, Math.floor(((y - radius * 0.7) / cssHeight) * GRID_ROWS));
      const maxRow = Math.min(GRID_ROWS - 1, Math.floor(((y + radius * 0.7) / cssHeight) * GRID_ROWS));

      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          const idx = r * GRID_COLS + c;
          if (clearedCells[idx] === 0) {
            clearedCells[idx] = 1;
            clearedCount += 1;
          }
        }
      }

      playGlassWipe();
      updateAshStatus();
    }

    ashCanvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') isDraggingTouch = true;
      wipeAt(e.clientX, e.clientY, 52);
    });

    ashCanvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        const radius = e.buttons > 0 ? 54 : 36;
        wipeAt(e.clientX, e.clientY, radius);
      } else if (isDraggingTouch) {
        wipeAt(e.clientX, e.clientY, 50);
      }
    });

    window.addEventListener('pointerup', () => {
      isDraggingTouch = false;
    });

    if (ashClearBtn) {
      ashClearBtn.addEventListener('click', () => {
        playTapeClick();
        ctx.clearRect(0, 0, cssWidth, cssHeight);
        clearedCells.fill(1);
        clearedCount = GRID_COLS * GRID_ROWS;
        isRevealed = true;
        ashStage.classList.add('is-revealed');
        if (ashProgressEl) ashProgressEl.textContent = 'The glass is clear';
      });
    }

    if (ashResetBtn) {
      ashResetBtn.addEventListener('click', () => {
        playTapeClick();
        isRevealed = false;
        clearedCells.fill(0);
        clearedCount = 0;
        ashStage.classList.remove('is-revealed');
        if (ashProgressEl) ashProgressEl.textContent = 'Wipe the glass';
        paintAshLayer();
      });
    }

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(resizeCanvas);
      ro.observe(ashStage);
    } else {
      window.addEventListener('resize', resizeCanvas);
    }
    resizeCanvas();
  }

  /* =========================================================
     4. THE UNRELIABLE SITE (OFF-SCREEN + TAB + IDLE)
     ========================================================= */
  const heroSection = document.getElementById('hero-section');
  const releaseSection = document.getElementById('release-section');
  const contactSection = document.getElementById('contact-section');
  const taglineEl = document.getElementById('studio-tagline');
  const mascotWrap = document.querySelector('.mascot-wrap');
  const idleWhisperEl = document.getElementById('idle-whisper');

  let heroVisible = true;
  let releaseVisible = false;
  let anomalyArmed = false;
  let taglineMutatedOnce = false;
  let taglineSeenShifted = false;
  let cam1Mutated = false;

  function applyOffscreenAnomalies() {
    if (!anomalyArmed) return;

    if (!heroVisible && !taglineMutatedOnce && taglineEl) {
      taglineEl.textContent = SHIFTED_TAGLINE;
      taglineEl.classList.add('is-shifted');
      taglineMutatedOnce = true;
    }

    if (!releaseVisible && !cam1Mutated) {
      camFeeds.cam1 = {
        src: './assets/05_rear_door_red_blackout.png',
        alt: 'Rear booth door in red emergency blackout',
        label: 'Rear Door — Power Lost',
        time: '1994-10-14 03:33'
      };
      cam1Mutated = true;

      const cam1Btn = feedButtons.find((b) => b.dataset.feed === 'cam1');
      if (cam1Btn) cam1Btn.classList.add('is-anomaly');
      if (activeFeed === 'cam1') {
        selectFeed('cam1', true);
      }
    }
  }

  if (typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.target === heroSection) {
            heroVisible = entry.isIntersecting;
            if (heroVisible && taglineMutatedOnce && !taglineSeenShifted) {
              taglineSeenShifted = true;
            } else if (!heroVisible && taglineSeenShifted && taglineEl) {
              taglineEl.textContent = ORIGINAL_TAGLINE;
              taglineEl.classList.remove('is-shifted');
            }
          }

          if (entry.target === releaseSection) {
            releaseVisible = entry.isIntersecting;
          }

          if (entry.target === contactSection && entry.isIntersecting) {
            anomalyArmed = true;
          }
        });

        applyOffscreenAnomalies();
      },
      { threshold: 0.15 }
    );

    if (heroSection) observer.observe(heroSection);
    if (releaseSection) observer.observe(releaseSection);
    if (contactSection) observer.observe(contactSection);
  }

  let titleRestoreTimer = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (titleRestoreTimer) clearTimeout(titleRestoreTimer);
      document.title = "it felt familiar, didn't it?";
      if (audioCtx && audioCtx.state === 'running') audioCtx.suspend();
    } else {
      if (soundEnabled && audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
      titleRestoreTimer = setTimeout(() => {
        document.title = DEFAULT_TITLE;
      }, 1600);
    }
  });

  let idleTimer = null;
  function resetIdle() {
    if (mascotWrap) mascotWrap.classList.remove('is-idle');
    if (idleWhisperEl) idleWhisperEl.classList.remove('is-visible');
    if (idleTimer) clearTimeout(idleTimer);

    idleTimer = setTimeout(() => {
      if (!heroVisible || document.hidden || !idleWhisperEl) return;
      idleWhisperEl.textContent = "don't stay still too long.";
      if (mascotWrap) mascotWrap.classList.add('is-idle');
      idleWhisperEl.classList.add('is-visible');
    }, 15000);
  }

  ['pointermove', 'keydown', 'scroll'].forEach((evt) => {
    window.addEventListener(evt, resetIdle, { passive: true });
  });
  resetIdle();
})();
