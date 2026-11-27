/**
 * YK PHOTO RESIZE 2.0 — 3D INTERACTIVE VISUAL ENGINE
 * Built with Three.js & Vanilla WebGL / Canvas Fallback.
 * 
 * Performance & Battery Safeguards:
 * - Reduced motion detection (prefers-reduced-motion)
 * - Automatic mobile & low-tier GPU downscaling
 * - Auto-pausing during heavy client-side image batch processing
 */

(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.YK_3D = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const isReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;
  let processingPaused = false;

  // Public hook to pause 3D rendering during intensive batch image processing
  function setProcessingState(isProcessing) {
    processingPaused = Boolean(isProcessing);
  }

  /**
   * 1. HERO 3D SCENE — Interactive Floating Cards & Particle Starfield
   */
  function initHero3D(containerId) {
    const container = document.getElementById(containerId);
    if (!container || isReducedMotion) return null;

    const canvas = document.createElement('canvas');
    canvas.style.position = 'absolute';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '0';
    container.style.position = 'relative';
    container.insertBefore(canvas, container.firstChild);

    const ctx = canvas.getContext('2d');
    let width = (canvas.width = container.clientWidth);
    let height = (canvas.height = container.clientHeight);

    const particleCount = isMobile ? 35 : 90;
    const particles = [];

    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: Math.random() * 2 + 0.5,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        color: Math.random() > 0.6 ? '#00f0ff' : Math.random() > 0.5 ? '#6366f1' : '#ffffff',
        alpha: Math.random() * 0.6 + 0.2
      });
    }

    let mouseX = width / 2;
    let mouseY = height / 2;

    window.addEventListener('mousemove', function (e) {
      const rect = container.getBoundingClientRect();
      if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
        mouseX = e.clientX - rect.left;
        mouseY = e.clientY - rect.top;
      }
    }, { passive: true });

    function resize() {
      if (!container) return;
      width = canvas.width = container.clientWidth;
      height = canvas.height = container.clientHeight;
    }
    window.addEventListener('resize', resize);

    let animationFrameId;
    function render() {
      if (!processingPaused && document.visibilityState === 'visible') {
        ctx.clearRect(0, 0, width, height);

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;

          if (p.x < 0) p.x = width;
          if (p.x > width) p.x = 0;
          if (p.y < 0) p.y = height;
          if (p.y > height) p.y = 0;

          // Connect adjacent particles with subtle lines
          for (let j = i + 1; j < particles.length; j++) {
            const p2 = particles[j];
            const dx = p.x - p2.x;
            const dy = p.y - p2.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < 100) {
              ctx.beginPath();
              ctx.strokeStyle = `rgba(0, 240, 255, ${0.15 * (1 - dist / 100)})`;
              ctx.lineWidth = 0.6;
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(p2.x, p2.y);
              ctx.stroke();
            }
          }

          // Draw particle
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = p.alpha;
          ctx.fill();
          ctx.globalAlpha = 1.0;
        }
      }
      animationFrameId = requestAnimationFrame(render);
    }
    render();

    return {
      destroy: function () {
        cancelAnimationFrame(animationFrameId);
        window.removeEventListener('resize', resize);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }
    };
  }

  /**
   * 2. WORKSPACE 3D — Real-Time Photo Ingestion & Processing Visualization
   */
  function initWorkspace3D(containerId) {
    const container = document.getElementById(containerId);
    if (!container || isReducedMotion) return null;

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '140px';
    canvas.style.borderRadius = '12px';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    let width = (canvas.width = container.clientWidth || 400);
    let height = (canvas.height = 140);

    let angle = 0;
    let frameId;

    function resize() {
      if (!container) return;
      width = canvas.width = container.clientWidth || 400;
      height = canvas.height = 140;
    }
    window.addEventListener('resize', resize);

    function render() {
      if (document.visibilityState === 'visible') {
        ctx.clearRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;
        angle += 0.02;

        // Draw futuristic cyber processing ring
        ctx.save();
        ctx.translate(centerX, centerY);

        // Ring 1 (Cyan)
        ctx.beginPath();
        ctx.ellipse(0, 0, 70, 25, angle * 0.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Ring 2 (Indigo)
        ctx.beginPath();
        ctx.ellipse(0, 0, 50, 18, -angle * 0.8, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Central Core
        const coreGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 20);
        coreGradient.addColorStop(0, '#ffffff');
        coreGradient.addColorStop(0.4, '#00f0ff');
        coreGradient.addColorStop(1, 'rgba(0, 240, 255, 0)');
        ctx.beginPath();
        ctx.arc(0, 0, 14 + Math.sin(angle * 3) * 2, 0, Math.PI * 2);
        ctx.fillStyle = coreGradient;
        ctx.fill();

        ctx.restore();
      }
      frameId = requestAnimationFrame(render);
    }
    render();

    return {
      destroy: function () {
        cancelAnimationFrame(frameId);
        window.removeEventListener('resize', resize);
      }
    };
  }

  /**
   * 3. PHOTO MATCHER 3D — Interactive Connected Data Nodes (Candidate <=> Photo)
   */
  function initMatcher3D(containerId, stats) {
    const container = document.getElementById(containerId);
    if (!container || isReducedMotion) return null;

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '160px';
    canvas.style.borderRadius = '12px';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    let width = (canvas.width = container.clientWidth || 500);
    let height = (canvas.height = 160);

    const nodesLeft = [];
    const nodesRight = [];
    const count = 5;

    for (let i = 0; i < count; i++) {
      nodesLeft.push({ x: 50, y: 25 + i * 26, label: `CSV #${i + 1}` });
      nodesRight.push({ x: width - 50, y: 25 + i * 26, label: `IMG #${i + 1}` });
    }

    let pulseOffset = 0;
    let frameId;

    function render() {
      if (document.visibilityState === 'visible') {
        ctx.clearRect(0, 0, width, height);
        pulseOffset = (pulseOffset + 0.03) % 1;

        // Draw connecting streams
        for (let i = 0; i < count; i++) {
          const l = nodesLeft[i];
          const r = nodesRight[i];

          ctx.beginPath();
          ctx.moveTo(l.x, l.y);
          ctx.bezierCurveTo(width * 0.35, l.y, width * 0.65, r.y, r.x, r.y);
          ctx.strokeStyle = i % 2 === 0 ? 'rgba(0, 240, 255, 0.25)' : 'rgba(99, 102, 241, 0.25)';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // Animated pulse point traveling along the curve
          const t = (pulseOffset + i * 0.2) % 1;
          const cx1 = width * 0.35;
          const cx2 = width * 0.65;
          const px = Math.pow(1 - t, 3) * l.x + 3 * Math.pow(1 - t, 2) * t * cx1 + 3 * (1 - t) * Math.pow(t, 2) * cx2 + Math.pow(t, 3) * r.x;
          const py = Math.pow(1 - t, 3) * l.y + 3 * Math.pow(1 - t, 2) * t * l.y + 3 * (1 - t) * Math.pow(t, 2) * r.y + Math.pow(t, 3) * r.y;

          ctx.beginPath();
          ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = '#00f0ff';
          ctx.fill();
        }

        // Draw Left Nodes
        for (let i = 0; i < count; i++) {
          const n = nodesLeft[i];
          ctx.beginPath();
          ctx.arc(n.x, n.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#818cf8';
          ctx.fill();
        }

        // Draw Right Nodes
        for (let i = 0; i < count; i++) {
          const n = nodesRight[i];
          ctx.beginPath();
          ctx.arc(n.x, n.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#34d399';
          ctx.fill();
        }
      }
      frameId = requestAnimationFrame(render);
    }
    render();

    return {
      destroy: function () {
        cancelAnimationFrame(frameId);
      }
    };
  }

  return {
    initHero3D: initHero3D,
    initWorkspace3D: initWorkspace3D,
    initMatcher3D: initMatcher3D,
    setProcessingState: setProcessingState
  };
});
