// 사용법: node render.js <출력폴더> [가로] [세로] [fps] [곡번호,곡번호…]  |  node render.js --stills <폴더>
const { chromium } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), path = require('path');
(async () => {
  const st = process.argv[2] === '--stills', a = process.argv.slice(st ? 3 : 2), out = a[0], W = +a[1] || 1920, H = +a[2] || 1080, fps = +a[3] || 30, only = a[4] && a[4].split(',').map(Number);
  fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch(), pg = await br.newPage(); pg.on('pageerror', e => { console.error(e); process.exit(1); });
  await pg.setContent('<canvas id=c></canvas>'); await pg.addScriptTag({ path: path.join(__dirname, 'patterns.js') }); await pg.addScriptTag({ path: path.join(__dirname, 'setlist.js') });
  const songs = await pg.evaluate(([W, H]) => { const c = document.getElementById('c'); c.width = W; c.height = H; globalThis.x = c.getContext('2d', { willReadFrequently: true }); return LED.SONGS; }, [W, H]);
  const frame = async (s, u, q) => Buffer.from(await pg.evaluate(([k, u, L, W, H, q]) => { LED.draw(x, W, H, k, u, L); return x.canvas.toDataURL('image/jpeg', q).split(',')[1]; }, [s.key, u, s.L, W, H, q]), 'base64');
  for (const s of songs) { if (only && !only.includes(s.i + 1)) continue; const n = songs.filter(q => q.team === s.team).indexOf(s) + 1, nm = `${s.team}_${String(n).padStart(2, '0')}_${s.title.replace(/[^\p{L}\p{N}]+/gu, '')}`;
    if (st) { for (const u of [.13, .62]) fs.writeFileSync(`${out}/${String(s.i + 1).padStart(2, '0')}_${u}.jpg`, await frame(s, u, .9)); continue; }
    const N = Math.round(s.L * 60 / s.bpm * fps), f = `${out}/${nm}_${s.bpm}BPM.mp4`;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', fps, '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-maxrate', '14M', '-bufsize', '28M', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', f], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let i = 0; i < N; i++) if (!ff.stdin.write(await frame(s, i / N, .95))) await new Promise(r => ff.stdin.once('drain', r));
    ff.stdin.end(); const code = await new Promise(r => ff.on('close', r)); if (code) process.exit(code); console.log(path.basename(f), N, (fs.statSync(f).size / 1e6).toFixed(1) + 'MB'); }
  await br.close();
})();
