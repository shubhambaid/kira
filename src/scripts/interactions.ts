const GLYPHS = '0123456789ABCDEF/:#_[]';
const STAGE_NAMES = [
  '01_DISCOVER',
  '02_ATTACK',
  '03_PROVE',
  '04_MAP',
  '05_FIX',
  '06_RETEST',
  '07_EVIDENCE',
];

function initDecryptOnScroll(reducedMotion: boolean): void {
  if (reducedMotion) return;

  const targets = document.querySelectorAll<HTMLElement>('[data-decrypt]');
  if (!targets.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        observer.unobserve(el);

        const finalStr = el.dataset.originalText || el.textContent || '';
        el.dataset.originalText = finalStr;
        el.setAttribute('aria-label', finalStr);

        let frame = 0;
        const totalFrames = 16;

        const tick = () => {
          frame++;
          const resolvedCount = Math.floor((frame / totalFrames) * finalStr.length);
          let out = '';
          for (let i = 0; i < finalStr.length; i++) {
            const ch = finalStr[i];
            if (i < resolvedCount || ch === ' ') {
              out += ch;
            } else {
              out += GLYPHS[(i * 7 + frame * 3) % GLYPHS.length];
            }
          }
          el.textContent = out;
          if (frame < totalFrames) {
            requestAnimationFrame(tick);
          } else {
            el.textContent = finalStr;
            el.removeAttribute('aria-label');
          }
        };

        requestAnimationFrame(tick);
      }
    },
    { threshold: 0.35 }
  );

  targets.forEach((el) => observer.observe(el));
}

function initLoopScrollPulse(reducedMotion: boolean): void {
  const section = document.getElementById('loop');
  const pulse = document.getElementById('loop-signal-pulse');
  const arc = document.getElementById('loop-progress-arc');
  const coreReadout = document.getElementById('loop-core-readout');
  const telemetryState = document.getElementById('loop-telemetry-state');
  const stepEls = Array.from(document.querySelectorAll<HTMLElement>('[data-loop-step]'));
  const svgNodes = Array.from(document.querySelectorAll<SVGGElement>('[data-loop-node]'));

  if (!section || !pulse || !arc || stepEls.length !== 7) return;

  const cx = 280;
  const cy = 280;
  const r = 196;
  const circumference = 2 * Math.PI * r; // ~1231.5

  let manualProgress: number | null = null;

  const applyProgress = (p: number) => {
    const clamped = Math.max(0, Math.min(1, p));
    // Sweep from stage 0 (top, -90deg) around all 7 stages (6/7 of full circle -> full circle)
    const angleFraction = (clamped * 6) / 7;
    const angle = -Math.PI / 2 + angleFraction * 2 * Math.PI;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);

    pulse.setAttribute('transform', `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
    const arcLen = Math.max(24, circumference * angleFraction);
    arc.setAttribute('stroke-dasharray', `${circumference.toFixed(1)}`);
    arc.setAttribute('stroke-dashoffset', `${(circumference - arcLen).toFixed(1)}`);

    const activeIdx = Math.min(6, Math.round(clamped * 6));

    if (coreReadout) {
      coreReadout.textContent = `STAGE 0${activeIdx + 1}/07`;
    }
    if (telemetryState) {
      telemetryState.textContent = STAGE_NAMES[activeIdx] || '01_DISCOVER';
    }

    stepEls.forEach((el, idx) => {
      el.classList.toggle('is-active', idx === activeIdx);
    });

    svgNodes.forEach((g, idx) => {
      const passedOrActive = idx <= activeIdx;
      const ring = g.querySelector('.loop-node-ring');
      const dot = g.querySelector('.loop-node-dot');
      const label = g.querySelector('.loop-node-label');
      const col = idx === activeIdx ? '#39FF88' : passedOrActive ? '#E8E6E1' : '#7D7B75';
      if (ring) ring.setAttribute('stroke', col);
      if (dot) dot.setAttribute('fill', idx === activeIdx ? '#39FF88' : '#E8E6E1');
      if (label) label.setAttribute('fill', idx === activeIdx ? '#39FF88' : '#E8E6E1');
    });
  };

  stepEls.forEach((el, idx) => {
    el.addEventListener('mouseenter', () => {
      manualProgress = idx / 6;
      applyProgress(manualProgress);
    });
    el.addEventListener('mouseleave', () => {
      manualProgress = null;
    });
  });

  if (reducedMotion) {
    applyProgress(1);
    return;
  }

  let ticking = false;
  const onScroll = () => {
    if (ticking || manualProgress !== null) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const rect = section.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // Progress 0 when section top enters at 70% vh, 1 when section bottom reaches 45% vh
      const startY = vh * 0.68;
      const totalTravel = Math.max(260, rect.height - vh * 0.28);
      const raw = (startY - rect.top) / totalTravel;
      applyProgress(raw);
    });
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

function initCopyEmail(): void {
  const btn = document.getElementById('copy-email-btn') as HTMLButtonElement | null;
  const toast = document.getElementById('copy-toast') as HTMLElement | null;
  if (!btn || !toast) return;

  let timer = 0;

  btn.addEventListener('click', async () => {
    const email = btn.dataset.email || '';
    if (!email) return;

    try {
      await navigator.clipboard.writeText(email);
    } catch {
      const input = document.createElement('textarea');
      input.value = email;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }

    const hint = btn.querySelector('.copy-hint');
    if (hint) hint.textContent = 'COPIED';
    toast.hidden = false;

    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      toast.hidden = true;
      if (hint) hint.textContent = 'COPY';
    }, 2400);
  });
}

export function initSiteInteractions(): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  initDecryptOnScroll(reducedMotion);
  initLoopScrollPulse(reducedMotion);
  initCopyEmail();
}
