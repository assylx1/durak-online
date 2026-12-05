// Бот суреттерін салатын скрипт (браузерде canvas арқылы). draw(kind) → canvas
(function () {
  const SANS = '"Segoe UI", Arial, "DejaVu Sans", sans-serif';
  const SERIF = 'Georgia, "Times New Roman", "DejaVu Serif", serif';
  const SIZES = { avatar: [640, 640], banner: [1280, 640], desc: [640, 360], vip: [1280, 640], win: [1280, 640], weekly: [1280, 640], bonus: [1280, 640], treg: [1280, 640], tq: [1280, 640], tsemi: [1280, 640], tfinal: [1280, 640] };
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function felt(c, W, H, a, b) {
    const g = c.createRadialGradient(W / 2, H * 0.42, 10, W / 2, H / 2, Math.max(W, H) * 0.75);
    g.addColorStop(0, a); g.addColorStop(1, b);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // фондағы әлсіз масть өрнегі
    c.save(); c.globalAlpha = 0.06; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const s = Math.round(Math.min(W, H) / 9), suits = ['♠', '♥', '♣', '♦'];
    c.font = `${s * 0.55}px ${SERIF}`;
    for (let y = 0, r = 0; y < H + s; y += s, r++) for (let x = (r % 2) * s / 2, i = r; x < W + s; x += s, i++) c.fillText(suits[i % 4], x, y);
    c.restore();
    // виньетка
    const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = v; c.fillRect(0, 0, W, H);
  }
  function card(c, x, y, w, h, rot, rank, suit, back) {
    c.save(); c.translate(x, y); c.rotate(rot * Math.PI / 180);
    c.shadowColor = 'rgba(0,0,0,0.45)'; c.shadowBlur = w * 0.18; c.shadowOffsetY = w * 0.06;
    rr(c, -w / 2, -h / 2, w, h, w * 0.09);
    if (back) {
      const g = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); g.addColorStop(0, '#7a1020'); g.addColorStop(1, '#3d0610');
      c.fillStyle = g; c.fill(); c.shadowColor = 'transparent';
      c.lineWidth = w * 0.035; c.strokeStyle = '#e8c35a'; c.stroke();
      rr(c, -w / 2 + w * 0.1, -h / 2 + w * 0.1, w * 0.8, h - w * 0.2, w * 0.05); c.lineWidth = w * 0.015; c.stroke();
      c.fillStyle = '#e8c35a'; c.font = `bold ${w * 0.42}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('♦', 0, 0);
      c.restore(); return;
    }
    c.fillStyle = '#fbf8f0'; c.fill(); c.shadowColor = 'transparent';
    c.lineWidth = w * 0.03; c.strokeStyle = '#e2b84a'; c.stroke();
    const red = suit === '♥' || suit === '♦';
    c.fillStyle = red ? '#d3202f' : '#16181d'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `bold ${w * 0.26}px ${SANS}`; c.fillText(rank, -w * 0.32, -h * 0.36);
    c.font = `${w * 0.2}px ${SERIF}`; c.fillText(suit, -w * 0.32, -h * 0.2);
    c.font = `${w * 0.62}px ${SERIF}`; c.fillText(suit, 0, h * 0.08);
    c.restore();
  }
  function title(c, text, x, y, size, opts) {
    opts = opts || {};
    c.save(); c.textAlign = opts.align || 'center'; c.textBaseline = 'middle';
    c.font = `900 ${size}px ${opts.font || SANS}`;
    if (opts.max) { const mw = c.measureText(text).width; if (mw > opts.max) { size = size * opts.max / mw; c.font = `900 ${size}px ${opts.font || SANS}`; } }
    const g = c.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    (opts.colors || ['#fff6c8', '#f7d257', '#c98a12']).forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col));
    c.lineJoin = 'round'; c.lineWidth = size * 0.16; c.strokeStyle = opts.stroke || '#3a2300';
    c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = size * 0.15; c.shadowOffsetY = size * 0.06;
    c.strokeText(text, x, y); c.shadowColor = 'transparent';
    c.fillStyle = g; c.fillText(text, x, y);
    c.restore();
  }
  function sub(c, text, x, y, size, color, align) {
    c.save(); c.textAlign = align || 'center'; c.textBaseline = 'middle'; c.font = `600 ${size}px ${SANS}`;
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = size * 0.3; c.fillStyle = color || '#e9f5ec'; c.fillText(text, x, y); c.restore();
  }
  function chip(c, text, x, y, size, bg, fg) {
    c.save(); c.font = `700 ${size}px ${SANS}`;
    const w = c.measureText(text).width + size * 1.4, h = size * 1.9;
    rr(c, x, y - h / 2, w, h, h / 2); c.fillStyle = bg || 'rgba(0,0,0,0.35)'; c.fill();
    c.lineWidth = 2; c.strokeStyle = 'rgba(247,210,87,0.65)'; c.stroke();
    c.fillStyle = fg || '#fff'; c.textBaseline = 'middle'; c.fillText(text, x + size * 0.7, y + 1);
    c.restore(); return w;
  }
  function chipRow(c, items, cx, y, size, bg) {
    c.save(); c.font = `700 ${size}px ${SANS}`;
    const ws = items.map(t => c.measureText(t).width + size * 1.4), gap = size * 0.55;
    c.restore();
    let x = cx - (ws.reduce((a, b) => a + b, 0) + gap * (items.length - 1)) / 2;
    items.forEach((t, i) => { chip(c, t, x, y, size, bg); x += ws[i] + gap; });
  }
  function glow(c, x, y, r, col) {
    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function rays(c, x, y, r, n, col) {
    c.save(); c.translate(x, y); c.fillStyle = col;
    for (let i = 0; i < n; i++) { c.rotate(Math.PI * 2 / n); c.beginPath(); c.moveTo(0, 0); c.lineTo(r, -r * 0.09); c.lineTo(r, r * 0.09); c.closePath(); c.fill(); }
    c.restore();
  }
  function crown(c, x, y, s) {
    c.save(); c.translate(x, y);
    const g = c.createLinearGradient(0, -s / 2, 0, s / 2); g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#f5c542'); g.addColorStop(1, '#b07a0c');
    c.beginPath(); c.moveTo(-s / 2, s * 0.3); c.lineTo(-s / 2, -s * 0.25); c.lineTo(-s * 0.25, s * 0.02); c.lineTo(0, -s * 0.4); c.lineTo(s * 0.25, s * 0.02); c.lineTo(s / 2, -s * 0.25); c.lineTo(s / 2, s * 0.3); c.closePath();
    c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = s * 0.15; c.fillStyle = g; c.fill(); c.shadowColor = 'transparent';
    c.lineWidth = s * 0.04; c.strokeStyle = '#6b4500'; c.stroke();
    c.fillStyle = '#e0303c'; [[-s / 2, -s * 0.25], [0, -s * 0.4], [s / 2, -s * 0.25]].forEach(([a, b]) => { c.beginPath(); c.arc(a, b, s * 0.07, 0, 7); c.fill(); });
    c.fillStyle = '#2fb8ff'; c.beginPath(); c.arc(0, s * 0.13, s * 0.08, 0, 7); c.fill();
    c.restore();
  }
  function trophy(c, x, y, s) {
    c.save(); c.translate(x, y);
    const g = c.createLinearGradient(-s / 2, 0, s / 2, 0); g.addColorStop(0, '#a8710a'); g.addColorStop(0.45, '#ffe58a'); g.addColorStop(1, '#b37b0d');
    c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = s * 0.12;
    c.lineWidth = s * 0.07; c.strokeStyle = '#d9a52a';
    c.beginPath(); c.arc(-s * 0.36, -s * 0.18, s * 0.16, Math.PI * 0.5, Math.PI * 1.5); c.stroke();
    c.beginPath(); c.arc(s * 0.36, -s * 0.18, s * 0.16, -Math.PI * 0.5, Math.PI * 0.5); c.stroke();
    c.fillStyle = g;
    c.beginPath(); c.moveTo(-s * 0.38, -s * 0.42); c.lineTo(s * 0.38, -s * 0.42); c.quadraticCurveTo(s * 0.36, s * 0.12, 0, s * 0.18); c.quadraticCurveTo(-s * 0.36, s * 0.12, -s * 0.38, -s * 0.42); c.fill();
    c.fillRect(-s * 0.07, s * 0.15, s * 0.14, s * 0.18);
    rr(c, -s * 0.26, s * 0.32, s * 0.52, s * 0.12, s * 0.03); c.fill();
    c.shadowColor = 'transparent'; c.fillStyle = '#7a4c00'; c.font = `bold ${s * 0.28}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('♠', 0, -s * 0.14);
    c.restore();
  }
  function diamond(c, x, y, s) {
    c.save(); c.translate(x, y);
    const g = c.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2); g.addColorStop(0, '#d9f6ff'); g.addColorStop(0.5, '#3cc6ff'); g.addColorStop(1, '#1565c0');
    c.shadowColor = 'rgba(60,198,255,0.6)'; c.shadowBlur = s * 0.4;
    c.beginPath(); c.moveTo(-s / 2, -s * 0.12); c.lineTo(-s * 0.25, -s * 0.4); c.lineTo(s * 0.25, -s * 0.4); c.lineTo(s / 2, -s * 0.12); c.lineTo(0, s * 0.45); c.closePath(); c.fillStyle = g; c.fill();
    c.shadowColor = 'transparent'; c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = s * 0.025;
    c.beginPath(); c.moveTo(-s / 2, -s * 0.12); c.lineTo(s / 2, -s * 0.12); c.moveTo(-s * 0.12, -s * 0.4); c.lineTo(0, s * 0.45); c.lineTo(s * 0.12, -s * 0.4); c.stroke();
    c.restore();
  }
  function coin(c, x, y, s) {
    c.save(); c.translate(x, y);
    const g = c.createRadialGradient(-s * 0.15, -s * 0.15, s * 0.05, 0, 0, s / 2); g.addColorStop(0, '#fff3b0'); g.addColorStop(0.6, '#f2bb2c'); g.addColorStop(1, '#a36b06');
    c.shadowColor = 'rgba(0,0,0,0.45)'; c.shadowBlur = s * 0.2; c.beginPath(); c.arc(0, 0, s / 2, 0, 7); c.fillStyle = g; c.fill();
    c.shadowColor = 'transparent'; c.lineWidth = s * 0.05; c.strokeStyle = '#8a5a00'; c.beginPath(); c.arc(0, 0, s * 0.38, 0, 7); c.stroke();
    c.fillStyle = '#8a5a00'; c.font = `900 ${s * 0.45}px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('₸', 0, s * 0.02);
    c.restore();
  }
  function fan(c, cx, cy, w, list, spread) {
    const n = list.length;
    list.forEach((k, i) => {
      const a = (i - (n - 1) / 2) * spread;
      const rad = a * Math.PI / 180;
      card(c, cx + Math.sin(rad) * w * 1.1, cy - Math.cos(rad) * w * 1.1 + w * 1.1 + Math.abs(a) * w * 0.004, w, w * 1.42, a, k[0], k[1], k[2]);
    });
  }
  // Турнир кестесі: екі жақтан 4+4 орын, ортада кубок. hi — жарқырайтын баған (0 іріктеу, 1 жартылай финал, 2 финал)
  function bracket(c, W, H, hi) {
    const top = H * 0.36, bot = H * 0.94, bw = 150, bh = 42, cx = W / 2;
    const colX = [70, 250, 430];
    const ys = col => { const n = 4 >> col, out = []; for (let i = 0; i < n; i++) out.push(top + (bot - top) * (i + 0.5) / n); return out; };
    for (const side of [-1, 1]) {
      const X = x => side < 0 ? x : W - x - bw;
      for (let col = 0; col < 3; col++) {
        ys(col).forEach((y, i) => {
          // байланыс сызықтары
          c.save(); c.strokeStyle = col < hi ? 'rgba(247,210,87,0.9)' : 'rgba(255,255,255,0.35)'; c.lineWidth = 4;
          if (col < 2) {
            const ny = ys(col + 1)[i >> 1], x1 = side < 0 ? X(colX[col]) + bw : X(colX[col]), x2 = side < 0 ? X(colX[col + 1]) : X(colX[col + 1]) + bw, mx = (x1 + x2) / 2;
            c.beginPath(); c.moveTo(x1, y); c.lineTo(mx, y); c.lineTo(mx, ny); c.lineTo(x2, ny); c.stroke();
          } else {
            const x1 = side < 0 ? X(colX[col]) + bw : X(colX[col]), x2 = cx + side * 90;
            c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke();
          }
          c.restore();
          c.save(); rr(c, X(colX[col]), y - bh / 2, bw, bh, 12);
          if (col === hi) { const g = c.createLinearGradient(0, y - bh / 2, 0, y + bh / 2); g.addColorStop(0, '#fff3b0'); g.addColorStop(1, '#e0a91f'); c.shadowColor = 'rgba(255,210,80,0.9)'; c.shadowBlur = 22; c.fillStyle = g; }
          else c.fillStyle = col < hi ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.35)';
          c.fill(); c.shadowColor = 'transparent'; c.lineWidth = 2; c.strokeStyle = 'rgba(247,210,87,0.7)'; c.stroke();
          c.fillStyle = col === hi ? '#5a3a00' : 'rgba(255,255,255,0.7)'; c.font = `bold 22px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(['♠', '♥', '♣', '♦'][(i + col + (side > 0 ? 2 : 0)) % 4], X(colX[col]) + bw / 2, y + 1);
          c.restore();
        });
      }
    }
    glow(c, cx, (top + bot) / 2, 170, hi === 2 ? 'rgba(255,215,90,0.55)' : 'rgba(255,215,90,0.25)');
    trophy(c, cx, (top + bot) / 2 + 5, hi === 2 ? 190 : 150);
  }
  function draw(kind, canvas) {
    const [W, H] = SIZES[kind];
    canvas = canvas || document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d');
    if (kind === 'avatar') {
      felt(c, W, H, '#1f8a4c', '#063d20');
      glow(c, W / 2, H * 0.42, W * 0.45, 'rgba(255,215,90,0.28)');
      fan(c, W / 2, H * 0.36, W * 0.25, [['К', '♥'], ['Т', '♠'], ['Д', '♣'], ['', '', 1]].slice(0, 3), 22);
      title(c, 'ДУРАК', W / 2, H * 0.76, W * 0.17, { max: W * 0.72 });
    } else if (kind === 'banner' || kind === 'desc') {
      felt(c, W, H, '#1f8a4c', '#063d20');
      const s = W / 1280;
      if (kind === 'desc') {
        glow(c, W * 0.5, H * 0.38, W * 0.4, 'rgba(255,215,90,0.25)');
        fan(c, W / 2, H * 0.3, W * 0.14, [['', '', 1], ['К', '♥'], ['Т', '♠'], ['Д', '♣'], ['', '', 1]], 16);
        title(c, 'ДУРАК', W / 2, H * 0.72, W * 0.12, { max: W * 0.8 });
        sub(c, 'онлайн карта ойыны · достарыңмен', W / 2, H * 0.86, W * 0.04);
      } else {
        glow(c, W * 0.25, H * 0.5, H * 0.6, 'rgba(255,215,90,0.25)');
        fan(c, W * 0.24, H * 0.45, 150 * s, [['', '', 1], ['К', '♥'], ['Т', '♠'], ['Д', '♣'], ['В', '♦']], 15);
        title(c, 'ДУРАК', W * 0.69, H * 0.3, 150 * s, { max: W * 0.5 });
        sub(c, 'онлайн карта ойыны', W * 0.69, H * 0.47, 40 * s);
        chipRow(c, ['Турнир', 'Апталық рейтинг', 'VIP'], W * 0.69, H * 0.66, 28 * s);
        chipRow(c, ['Тапсырмалар', 'Деңгей', 'Медальдар'], W * 0.69, H * 0.8, 28 * s);
      }
    } else if (kind === 'vip') {
      felt(c, W, H, '#3b2a6e', '#0d0820');
      glow(c, W * 0.25, H * 0.5, H * 0.7, 'rgba(255,200,60,0.35)');
      rays(c, W * 0.25, H * 0.5, H * 0.75, 24, 'rgba(255,220,120,0.08)');
      crown(c, W * 0.25, H * 0.46, 260);
      title(c, 'VIP', W * 0.66, H * 0.28, 170, { max: W * 0.5 });
      sub(c, 'ойынның ең жақсы мүмкіндіктері', W * 0.66, H * 0.45, 38, '#f3e9ff');
      chipRow(c, ['+20% ұтыс', '25% қайтару', 'VIP үстел'], W * 0.66, H * 0.63, 28, 'rgba(255,200,60,0.18)');
      chipRow(c, ['Бонус ×3', 'Ерекше безендіру'], W * 0.66, H * 0.78, 28, 'rgba(255,200,60,0.18)');
    } else if (kind === 'win') {
      felt(c, W, H, '#b3261e', '#3a0806');
      rays(c, W / 2, H * 0.42, W * 0.7, 28, 'rgba(255,225,120,0.10)');
      glow(c, W / 2, H * 0.4, H * 0.6, 'rgba(255,215,90,0.45)');
      trophy(c, W / 2, H * 0.36, 280);
      title(c, 'ТУРНИР ЖЕҢІМПАЗЫ', W / 2, H * 0.78, 92, { max: W * 0.9 });
      for (let i = 0; i < 6; i++) coin(c, W * (0.12 + (i % 3) * 0.06) + (i > 2 ? W * 0.64 : 0), H * (0.3 + ((i * 37) % 5) * 0.08), 70);
    } else if (kind === 'weekly') {
      felt(c, W, H, '#1d5fa8', '#06142e');
      rays(c, W / 2, H * 0.4, W * 0.7, 28, 'rgba(160,210,255,0.08)');
      glow(c, W / 2, H * 0.4, H * 0.6, 'rgba(255,215,90,0.35)');
      // тұғыр
      const P = [[W / 2 - 230, 110, '2', '#cfd8e3'], [W / 2, 150, '1', '#f5c542'], [W / 2 + 230, 80, '3', '#d08a4a']];
      P.forEach(([x, h, n, col]) => {
        const g = c.createLinearGradient(0, H * 0.62 - h, 0, H * 0.62); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0.4)');
        c.save(); c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 20; rr(c, x - 105, H * 0.62 - h, 210, h, 14); c.fillStyle = g; c.fill(); c.restore();
        title(c, n, x, H * 0.62 - h / 2, 70, { colors: ['#ffffff', '#f2f2f2'], stroke: 'rgba(0,0,0,0.6)' });
      });
      crown(c, W / 2, H * 0.62 - 150 - 70, 110);
      trophy(c, W / 2 - 230, H * 0.62 - 110 - 55, 90); trophy(c, W / 2 + 230, H * 0.62 - 80 - 55, 90);
      title(c, 'АПТА ЧЕМПИОНЫ', W / 2, H * 0.8, 92, { max: W * 0.9 });
    } else if (kind === 'treg') {
      felt(c, W, H, '#8a1c2b', '#22040a');
      rays(c, W * 0.25, H * 0.5, H * 0.8, 24, 'rgba(255,220,120,0.08)');
      glow(c, W * 0.25, H * 0.5, H * 0.6, 'rgba(255,215,90,0.4)');
      trophy(c, W * 0.25, H * 0.48, 300);
      title(c, 'ТУРНИР', W * 0.66, H * 0.28, 150, { max: W * 0.52 });
      sub(c, 'тіркелу ашық — қатыс та, жең!', W * 0.66, H * 0.45, 36);
      chipRow(c, ['4 · 8 · 16 ойыншы', 'Жарна → қор'], W * 0.66, H * 0.63, 28, 'rgba(255,200,60,0.18)');
      chipRow(c, ['Жеңімпаз бүкіл қорды алады'], W * 0.66, H * 0.78, 28, 'rgba(255,200,60,0.18)');
    } else if (kind === 'tq' || kind === 'tsemi' || kind === 'tfinal') {
      const hi = { tq: 0, tsemi: 1, tfinal: 2 }[kind];
      const col = [['#16707a', '#03191d'], ['#5b2a8a', '#12061f'], ['#a8261b', '#2a0603']][hi];
      felt(c, W, H, col[0], col[1]);
      if (hi === 2) rays(c, W / 2, H * 0.65, W * 0.8, 30, 'rgba(255,225,120,0.08)');
      title(c, ['ІРІКТЕУ', 'ЖАРТЫЛАЙ ФИНАЛ', 'ФИНАЛ'][hi], W / 2, H * 0.14, hi === 2 ? 110 : 96, { max: W * 0.86 });
      sub(c, ['отборочный тур', 'полуфинал', 'финал'][hi] + ' · турнир', W / 2, H * 0.27, 32);
      bracket(c, W, H, hi);
    } else if (kind === 'bonus') {
      felt(c, W, H, '#1f8a4c', '#063d20');
      glow(c, W * 0.24, H * 0.5, H * 0.6, 'rgba(255,215,90,0.35)');
      // сыйлық қорабы
      c.save(); c.translate(W * 0.24, H * 0.56);
      c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 30;
      rr(c, -150, -40, 300, 190, 18); c.fillStyle = '#d3202f'; c.fill();
      rr(c, -170, -110, 340, 80, 16); c.fillStyle = '#e8343f'; c.fill(); c.shadowColor = 'transparent';
      c.fillStyle = '#f7d257'; c.fillRect(-25, -110, 50, 260);
      c.lineWidth = 26; c.strokeStyle = '#f7d257';
      c.beginPath(); c.ellipse(-60, -140, 60, 34, -0.4, 0, 7); c.stroke(); c.beginPath(); c.ellipse(60, -140, 60, 34, 0.4, 0, 7); c.stroke();
      c.restore();
      coin(c, W * 0.07, H * 0.3, 90); coin(c, W * 0.41, H * 0.22, 70); coin(c, W * 0.42, H * 0.82, 80); diamond(c, W * 0.06, H * 0.78, 80);
      title(c, 'БОНУС ДАЙЫН!', W * 0.72, H * 0.38, 104, { max: W * 0.48 });
      sub(c, 'кіріп, тегін ₸ ал', W * 0.72, H * 0.56, 42);
      sub(c, 'және тапсырмаларды орында', W * 0.72, H * 0.65, 34, '#cfe9d6');
    }
    return canvas;
  }
  (typeof window !== 'undefined' ? window : globalThis).__drawBot = { draw, SIZES };
})();
