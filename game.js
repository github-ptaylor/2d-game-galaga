(() => {
  // Neon Galax — Galaga‑like arcade shooter
  // Separate JS file per requirement. Vibrant UI via CSS and neon effects.

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const ui = {
    score: document.getElementById('score'),
    level: document.getElementById('level'),
    lives: document.getElementById('lives'),
    message: document.getElementById('message'),
    overlay: document.getElementById('overlay'),
    startBtn: document.getElementById('startBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
  };

  // Responsive canvas with device pixel ratio
  const DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  let W = 0, H = 0;
  // Flag to avoid calling makeStars() before star array exists
  let starfieldInitialized = false;
  function resize() {
    W = Math.floor(window.innerWidth * DPR);
    H = Math.floor(window.innerHeight * DPR);
    canvas.width = W; canvas.height = H;
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    // Rebuild starfield density after initialization
    if (starfieldInitialized && typeof makeStars === 'function') makeStars();
  }
  // Defer resize hookup until after starfield is initialized below

  // RNG helpers
  const rand = (a=0, b=1) => a + Math.random()*(b-a);
  const randi = (a, b) => Math.floor(rand(a, b+1));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = (arr) => arr[(Math.random()*arr.length)|0];

  // Pause helpers
  function setPauseLabel() {
    if (!ui.pauseBtn) return;
    ui.pauseBtn.textContent = (state === 'paused') ? 'Resume' : 'Pause';
    ui.pauseBtn.setAttribute('aria-label', ui.pauseBtn.textContent);
  }

  function togglePause() {
    if (state === 'menu' || state === 'gameover') return;
    if (state === 'playing') { state = 'paused'; showOverlay('Paused — Press Enter or P to Resume'); }
    else if (state === 'paused') { state = 'playing'; hideOverlay(); }
    setPauseLabel();
  }

  // Input
  const keys = new Set();
  function onKeyDown(e) {
    const k = e.key;
    const code = e.code;
    const isEnter = k === 'Enter' || code === 'Enter' || code === 'NumpadEnter';
    const isSpace = k === ' ' || k === 'Space' || code === 'Space';
    const isMove = k === 'ArrowLeft' || k === 'ArrowRight' || k === 'a' || k === 'A' || k === 'd' || k === 'D' || k==='ArrowUp' || k==='ArrowDown' || k==='w' || k==='W' || k==='s' || k==='S';
    const isPauseKey = k==='p' || k==='P' || code==='Escape';
    if (isEnter || isSpace || isMove || isPauseKey) e.preventDefault();
    keys.add(k);
    // Quick start from any primary control while in menu/gameover
    if ((state === 'menu' || state === 'gameover') && (isEnter || isSpace || isMove)) {
      startGame();
      return;
    }
    // Pause/resume via Enter/P/Escape
    if ((isEnter || isPauseKey) && state !== 'menu' && state !== 'gameover') {
      togglePause();
    }
  }
  function onKeyUp(e) { keys.delete(e.key); }
  // Use document-level listeners to ensure keys work even when a button is focused
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('keyup', onKeyUp, true);

  // Simple WebAudio bleeps (optional)
  let audioCtx;
  function bleep(type='sine', freq=440, dur=0.07, vol=0.06) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.value = vol;
      o.connect(g); g.connect(audioCtx.destination);
      const now = audioCtx.currentTime;
      o.start(now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.stop(now + dur + 0.02);
    } catch(_) {}
  }

  // Screen shake
  let shakeMag = 0; let shakeTime = 0;
  function shake(mag=6*DPR, time=180) { shakeMag = Math.max(shakeMag, mag); shakeTime = Math.max(shakeTime, time); }

  // Stars background
  const stars = [];
  function makeStars() {
    stars.length = 0;
    const layers = [0.4, 0.7, 1.0];
    const count = Math.round((W*H) / (14000 / DPR));
    for (let i=0;i<count;i++) {
      const z = pick(layers);
      stars.push({ x: rand(0,W), y: rand(0,H), z, s: rand(0.6,1.7)*DPR, c: `hsla(${rand(180,320)},100%,${rand(55,85)}%,${rand(0.6,0.95)})` });
    }
  }
  makeStars();
  starfieldInitialized = true;
  // Now safe to size and hook resize listener
  resize();
  window.addEventListener('resize', resize);

  // Entities
  const bullets = []; // player bullets
  const enemyBullets = [];
  const enemies = [];
  const particles = [];
  const floatTexts = [];
  const powerups = [];

  const player = {
    x: W/2, y: H*0.88,
    w: 22*DPR, h: 26*DPR,
    speed: 0.6*DPR,
    cool: 0,
    lives: 3,
    score: 0,
    rapidTimer: 0,
    spreadTimer: 0,
    shieldTimer: 0,
  };

  let level = 1;
  let state = 'menu';
  let last = 0;
  let formationPhase = 0;
  let diveCooldown = 2000; // ms between dives
  let nextDiveAt = 0;

  function resetAll() {
    bullets.length = 0; enemyBullets.length = 0; enemies.length = 0; particles.length = 0; powerups.length = 0;
    player.x = W/2; player.y = H*0.88; player.cool = 0; player.rapidTimer = 0; player.spreadTimer = 0; player.shieldTimer = 0;
    formationPhase = 0; nextDiveAt = 0; diveCooldown = Math.max(800, 2200 - level*80);
  }

  function startGame() {
    hideOverlay();
    level = 1; player.score = 0; player.lives = 3;
    resetAll();
    spawnWave(level);
    state = 'playing';
    setPauseLabel();
  }

  function showOverlay(text) { ui.overlay.classList.add('visible'); ui.message.textContent = text || ''; }
  function hideOverlay() { ui.overlay.classList.remove('visible'); ui.message.textContent=''; }

  ui.startBtn.addEventListener('click', startGame);
  ui.startBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      startGame();
    }
  });
  // Also allow clicking the canvas to start
  canvas.addEventListener('click', () => { if (state === 'menu' || state === 'gameover') startGame(); });
  if (ui.pauseBtn) ui.pauseBtn.addEventListener('click', togglePause);

  // HUD updates
  function updateHUD() {
    ui.score.textContent = String(player.score).padStart(6,'0');
    ui.level.textContent = level;
    ui.lives.setAttribute('data-hearts', '❤'.repeat(player.lives));
  }

  function spawnWave(n=1) {
    const cols = 10; const rows = 5;
    const gapX = Math.min(70*DPR, (W*0.8)/(cols));
    const gapY = 48*DPR;
    const startX = (W - (cols-1)*gapX)/2;
    const startY = H*0.16;
    enemies.length = 0;
    for (let r=0;r<rows;r++) {
      for (let c=0;c<cols;c++) {
        const type = r<1? 'saucer' : r<3? 'bug' : 'diamond';
        const baseX = startX + c*gapX + rand(-4,4)*DPR;
        const baseY = startY + r*gapY + rand(-3,3)*DPR;
        const hp = type==='saucer' ? 3 : type==='bug' ? 2 : 1;
        const value = type==='saucer' ? 150 : type==='bug' ? 100 : 70;
        enemies.push({ type, baseX, baseY, x: baseX, y: baseY, hp, value, w: 28*DPR, h: 22*DPR, t: rand(0,Math.PI*2), diving:false, diveT:0, colorHue: (r*60 + c*8 + randi(-10,10))%360 });
      }
    }
  }

  // Drawing helpers
  function withGlow(fn, color, glow=12) {
    ctx.save();
    ctx.shadowColor = color; ctx.shadowBlur = glow;
    fn();
    ctx.restore();
  }

  function drawPlayer(p) {
    const cx = p.x, cy = p.y; const w = p.w, h = p.h;
    const color = '#00f5ff';
    withGlow(() => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - h*0.6);
      ctx.lineTo(cx - w*0.6, cy + h*0.6);
      ctx.lineTo(cx, cy + h*0.3);
      ctx.lineTo(cx + w*0.6, cy + h*0.6);
      ctx.closePath();
      ctx.strokeStyle = color; ctx.lineWidth = 2*DPR; ctx.stroke();
      ctx.fillStyle = 'rgba(0,245,255,0.15)'; ctx.fill();
      // canopy
      ctx.beginPath(); ctx.arc(cx, cy, h*0.28, 0, Math.PI*2);
      ctx.strokeStyle = '#ff00e6'; ctx.lineWidth = 1.5*DPR; ctx.stroke();
      ctx.fillStyle = 'rgba(255,0,230,0.12)'; ctx.fill();
    }, 'rgba(0,245,255,0.9)', 18);

    if (p.shieldTimer > 0) {
      const a = 0.35 + 0.15*Math.sin(perfNow*0.01);
      withGlow(() => {
        ctx.beginPath(); ctx.arc(cx, cy, Math.max(w,h)*0.85, 0, Math.PI*2);
        ctx.strokeStyle = `rgba(0,255,163,${a})`; ctx.lineWidth = 2*DPR; ctx.stroke();
      }, 'rgba(0,255,163,0.9)', 20);
    }
  }

  function drawEnemy(e) {
    const {x,y,w,h,type,colorHue} = e;
    const color = `hsl(${colorHue},100%,60%)`;
    withGlow(() => {
      ctx.strokeStyle = color; ctx.lineWidth = 2*DPR;
      ctx.fillStyle = `hsla(${colorHue},100%,50%,0.14)`;
      ctx.beginPath();
      if (type==='diamond') {
        ctx.moveTo(x, y-h*0.7);
        ctx.lineTo(x-w*0.6, y);
        ctx.lineTo(x, y+h*0.7);
        ctx.lineTo(x+w*0.6, y);
        ctx.closePath();
      } else if (type==='bug') {
        ctx.ellipse(x, y, w*0.55, h*0.5, 0, 0, Math.PI*2);
        ctx.moveTo(x-w*0.7,y); ctx.lineTo(x-w*1.0,y+h*0.2); ctx.moveTo(x+w*0.7,y); ctx.lineTo(x+w*1.0,y+h*0.2);
      } else if (type==='saucer') {
        ctx.ellipse(x, y, w*0.6, h*0.35, 0, 0, Math.PI*2);
        ctx.moveTo(x-w*0.5,y); ctx.lineTo(x+w*0.5,y);
        ctx.moveTo(x, y-h*0.4); ctx.arc(x, y-h*0.4, h*0.18, 0, Math.PI*2);
      }
      ctx.stroke(); ctx.fill();
    }, color, 16);
  }

  function drawBullet(b, enemy=false) {
    const c = enemy ? '#ffe600' : '#00ffa3';
    withGlow(() => {
      ctx.beginPath(); ctx.moveTo(b.x, b.y - 6*DPR); ctx.lineTo(b.x, b.y + 6*DPR);
      ctx.strokeStyle = c; ctx.lineWidth = 2*DPR; ctx.stroke();
    }, c, 10);
  }

  function addExplosion(x, y, hue=200, power=18) {
    for (let i=0;i<power;i++) {
      particles.push({ x, y, vx: rand(-1,1)*DPR*1.6, vy: rand(-1.5,1.2)*DPR*1.6, life: rand(260,520), age:0, size: rand(1.2,2.6)*DPR, hue: (hue + randi(-20,20))%360 });
    }
  }

  function drawParticles(dt) {
    for (let i=particles.length-1;i>=0;i--) {
      const p = particles[i]; p.age += dt; p.x += p.vx*dt*0.06; p.y += p.vy*dt*0.06; p.vy += 0.0004*dt;
      const a = clamp(1 - p.age/p.life, 0, 1);
      if (a <= 0) { particles.splice(i,1); continue; }
      const c = `hsla(${p.hue},100%,60%,${a})`;
      withGlow(() => {
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI*2); ctx.fill();
      }, c, 8);
    }
  }

  function spawnPower(x,y) {
    const kinds = ['rapid','spread','shield'];
    const kind = pick(kinds);
    powerups.push({ x, y, kind, vy: 0.08*DPR, age:0 });
  }

  function addFloatingText(text, x, y, color='#ffffff') {
    floatTexts.push({ text, x, y, color, age:0, life: 900 });
  }

  function updateFloatingTexts(dt) {
    for (let i=floatTexts.length-1;i>=0;i--) {
      const f = floatTexts[i]; f.age += dt; f.y -= 0.03*dt; // drift up
      if (f.age > f.life) floatTexts.splice(i,1);
    }
  }

  function drawPowerup(pw) {
    const map = { rapid: '#00ffa3', spread: '#ff00e6', shield: '#00f5ff' };
    const c = map[pw.kind] || '#fff';
    withGlow(()=>{
      ctx.beginPath(); ctx.arc(pw.x, pw.y, 9*DPR, 0, Math.PI*2);
      ctx.strokeStyle = c; ctx.lineWidth = 2*DPR; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
      ctx.fillStyle = c; ctx.font = `${10*DPR}px sans-serif`; ctx.textAlign='center'; ctx.textBaseline='middle';
      const symbol = pw.kind==='rapid'? 'R' : pw.kind==='spread'? 'S' : '⛨';
      ctx.fillText(symbol, pw.x, pw.y+0.5*DPR);
    }, c, 12);
  }

  function firePlayer() {
    const now = perfNow;
    const rate = player.rapidTimer>0 ? 110 : 260;
    if (now - player.cool < rate) return;
    player.cool = now;
    const shots = player.spreadTimer>0 ? 3 : 1;
    const spread = 0.16;
    for (let i=0;i<shots;i++) {
      const angle = (shots===1)? 0 : (-spread + i*(spread*2)/(shots-1));
      bullets.push({ x: player.x, y: player.y - player.h*0.6, vy: -0.9*DPR, vx: Math.sin(angle)*0.55*DPR });
    }
    bleep('triangle', 680, 0.05, 0.05);
  }

  function fireEnemy(e) {
    enemyBullets.push({ x: e.x, y: e.y+e.h*0.4, vy: 0.35*DPR, vx: rand(-0.05,0.05)*DPR });
    bleep('sawtooth', 240, 0.07, 0.04);
  }

  // Collision helper
  function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
    return Math.abs(ax-bx) < (aw/2 + bw/2) && Math.abs(ay-by) < (ah/2 + bh/2);
  }

  // Main loop
  let perfNow = performance.now();
  function loop(t) {
    const dt = clamp(t - perfNow, 0, 50); // ms
    perfNow = t;
    if (state !== 'paused') update(dt);
    render(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function update(dt) {
    updateHUD();

    // Stars parallax
    for (const s of stars) {
      s.y += s.z * 0.04 * dt; if (s.y>H) { s.y = -4; s.x = rand(0,W); }
    }

    if (state !== 'playing') return;

    // Timers
    if (player.rapidTimer>0) player.rapidTimer -= dt;
    if (player.spreadTimer>0) player.spreadTimer -= dt;
    if (player.shieldTimer>0) player.shieldTimer -= dt;

    // Player movement
    let dx = 0, dy = 0;
    if (keys.has('ArrowLeft') || keys.has('a') || keys.has('A')) dx -= 1;
    if (keys.has('ArrowRight') || keys.has('d') || keys.has('D')) dx += 1;
    if (keys.has('ArrowUp') || keys.has('w') || keys.has('W')) dy -= 1;
    if (keys.has('ArrowDown') || keys.has('s') || keys.has('S')) dy += 1;
    player.x = clamp(player.x + dx*player.speed*dt, 20*DPR, W-20*DPR);
    const minY = H*0.6; // allow vertical movement in bottom 40% of screen
    const maxY = H - 20*DPR;
    player.y = clamp(player.y + dy*player.speed*dt, minY, maxY);

    if (keys.has(' ') || keys.has('Space')) firePlayer();

    // Bullets
    for (let i=bullets.length-1;i>=0;i--) {
      const b = bullets[i]; b.x += b.vx*dt; b.y += b.vy*dt;
      if (b.y < -20) bullets.splice(i,1);
    }

    for (let i=enemyBullets.length-1;i>=0;i--) {
      const b = enemyBullets[i]; b.x += b.vx*dt; b.y += b.vy*dt;
      if (b.y > H+30) enemyBullets.splice(i,1);
    }

    // Floating texts
    updateFloatingTexts(dt);

    // Formation update
    formationPhase += dt*0.0022;
    const sway = Math.sin(formationPhase)*40*DPR;
    const bob = Math.sin(formationPhase*2)*10*DPR;

    // Enemy behavior
    const alive = enemies.filter(e=>e.hp>0);
    for (const e of alive) {
      if (!e.diving) {
        const amp = (e.type==='saucer'? 18 : e.type==='bug'? 14 : 10) * DPR;
        e.x = e.baseX + sway + Math.sin(e.t + formationPhase*1.3)*amp*0.3;
        e.y = e.baseY + bob + Math.cos(e.t + formationPhase*1.7)*amp*0.2;
      } else {
        // Dive path
        e.diveT += dt * 0.0012;
        const t01 = e.diveT;
        e.x += e.vx*dt; e.y += e.vy*dt;
        e.vx += Math.sin(t01*8 + e.t)*0.0008*dt;
        e.vy += 0.0005*dt; // gravity-ish
        if (Math.random()<0.008) fireEnemy(e);
        if (e.y > H + 40*DPR || t01>6) {
          // return to formation
          e.diving=false; e.diveT=0; e.vx=0; e.vy=0; e.x = e.baseX + sway; e.y = e.baseY + bob;
        }
      }
    }

    // Launch a diver sometimes
    if (perfNow > nextDiveAt && alive.length>0) {
      const e = pick(alive);
      if (e && !e.diving) {
        e.diving = true; e.diveT = 0; e.vx = rand(-0.12,0.12)*DPR; e.vy = rand(0.15,0.22)*DPR;
        nextDiveAt = perfNow + rand(diveCooldown*0.6, diveCooldown*1.2);
      }
    }

    // Collisions bullets -> enemies
    for (let i=bullets.length-1;i>=0;i--) {
      const b = bullets[i];
      for (let j=enemies.length-1;j>=0;j--) {
        const e = enemies[j]; if (e.hp<=0) continue;
        if (aabb(b.x,b.y,4*DPR,8*DPR, e.x,e.y,e.w,e.h)) {
          bullets.splice(i,1); e.hp -= 1;
          addExplosion(b.x, b.y, e.colorHue, 8);
          if (e.hp<=0) {
            player.score += e.value; addFloatingText(`+${e.value}`, e.x, e.y, `hsl(${e.colorHue},100%,70%)`);
            shake(10*DPR, 180); bleep('square', 420, 0.06, 0.05);
            addExplosion(e.x, e.y, e.colorHue, 28);
            if (Math.random()<0.08) spawnPower(e.x,e.y);
          } else {
            bleep('sine', 500, 0.03, 0.03);
          }
          break;
        }
      }
    }

    // Collisions enemyBullets -> player
    for (let i=enemyBullets.length-1;i>=0;i--) {
      const b = enemyBullets[i];
      if (aabb(b.x,b.y,4*DPR,8*DPR, player.x,player.y, player.w,player.h)) {
        enemyBullets.splice(i,1);
        if (player.shieldTimer>0) {
          addExplosion(player.x, player.y, 160, 12);
          player.shieldTimer = Math.max(0, player.shieldTimer-600);
        } else {
          playerHit();
        }
      }
    }

    // Enemies collide with player
    for (const e of alive) {
      if (aabb(player.x,player.y, player.w,player.h, e.x,e.y,e.w,e.h)) {
        if (player.shieldTimer>0) { e.hp=0; addExplosion(e.x,e.y,e.colorHue,26); player.score += e.value; }
        else playerHit();
      }
    }

    // Powerups
    for (let i=powerups.length-1;i>=0;i--) {
      const pw = powerups[i]; pw.y += pw.vy*dt; pw.age += dt;
      if (pw.y > H+30) { powerups.splice(i,1); continue; }
      if (aabb(player.x,player.y, player.w,player.h, pw.x,pw.y, 18*DPR,18*DPR)) {
        if (pw.kind==='rapid') player.rapidTimer = 8000;
        if (pw.kind==='spread') player.spreadTimer = 8000;
        if (pw.kind==='shield') player.shieldTimer = 6000;
        player.score += 50; addFloatingText('+50', pw.x, pw.y, '#ffe600');
        addExplosion(pw.x, pw.y, pw.kind==='shield'? 160 : pw.kind==='rapid'? 150 : 300, 14);
        bleep('triangle', 880, 0.12, 0.06);
        powerups.splice(i,1);
      }
    }

    // Win/level clear
    if (enemies.every(e=>e.hp<=0)) {
      level += 1; updateHUD();
      resetAll();
      spawnWave(level);
      showOverlay(`Level ${level} — Go!`);
      setTimeout(()=> hideOverlay(), 900);
    }
  }

  function playerHit() {
    addExplosion(player.x, player.y, 180, 30); shake(16*DPR, 280); bleep('sawtooth', 140, 0.12, 0.06);
    player.lives -= 1; updateHUD();
    if (player.lives <= 0) {
      state = 'gameover';
      showOverlay(`Game Over — Score ${player.score}. Press Enter to Retry`);
    } else {
      // brief respawn invulnerability
      player.shieldTimer = 1800; player.x = W/2;
    }
  }

  function render(dt) {
    // camera shake
    let ox = 0, oy = 0;
    if (shakeTime > 0) {
      shakeTime -= dt; const a = shakeTime/300; ox = (Math.random()-0.5)*shakeMag*a; oy=(Math.random()-0.5)*shakeMag*a; if (shakeTime<=0) shakeMag=0;
    }

    // Clear with subtle gradient
    const g = ctx.createLinearGradient(0,0,0,H);
    g.addColorStop(0,'rgba(0,10,30,0.85)'); g.addColorStop(1,'rgba(5,0,25,0.9)');
    ctx.fillStyle = g; ctx.fillRect(0,0,W,H);

    ctx.save(); ctx.translate(ox, oy);

    // Starfield
    for (const s of stars) {
      ctx.fillStyle = s.c; ctx.beginPath(); ctx.arc(s.x, s.y, s.s, 0, Math.PI*2); ctx.fill();
    }

    // Entities
    drawParticles(dt);

    for (const b of bullets) drawBullet(b,false);
    for (const b of enemyBullets) drawBullet(b,true);

    for (const e of enemies) if (e.hp>0) drawEnemy(e);

    if (state !== 'gameover') drawPlayer(player);

    for (const pw of powerups) drawPowerup(pw);

    // Floating score texts
    for (const f of floatTexts) {
      const a = clamp(1 - f.age/f.life, 0, 1);
      const c = f.color || '#ffffff';
      withGlow(() => {
        ctx.font = `${12*DPR}px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = c; ctx.globalAlpha = 0.2 + 0.8*a;
        ctx.fillText(f.text, f.x, f.y);
        ctx.globalAlpha = 1;
      }, c, 10);
    }

    ctx.restore();

    // HUD message pulses in playing
    if (state==='playing') {
      const p = Math.sin(perfNow*0.006);
      ui.message.textContent = (player.spreadTimer>0? 'Spread' : '') + (player.rapidTimer>0? (player.spreadTimer>0?' + ':'')+'Rapid' : '') + (player.shieldTimer>0? ((player.rapidTimer>0||player.spreadTimer>0)?' + ':'')+'Shield' : '');
      ui.message.style.opacity = ui.message.textContent? String(0.6 + 0.3*(p*0.5+0.5)) : '0';
    }
  }

  // Initial overlay visible by default in HTML
  updateHUD();
})();
