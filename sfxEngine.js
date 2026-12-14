const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { ffmpegPath } = require('./mediaProbe');

function runExec(bin, args, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { maxBuffer: 5 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      resolve({ stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

/**
 * Generates lightweight studio CapCut-style SFX MP3 files locally if missing.
 */
async function ensureBuiltInSfx(sfxDir) {
  if (!fs.existsSync(sfxDir)) fs.mkdirSync(sfxDir, { recursive: true });

  const specs = [
    {
      name: 'sfx_whoosh.mp3',
      expr: '0.45*(random(0)-0.5)*sin(PI*t/0.38)*exp(-2.5*abs(t-0.19))+0.20*sin(2*PI*(160+420*t)*t)*sin(PI*t/0.38)',
      af: 'bandpass=f=950:width_type=h:w=1400,afade=t=in:st=0:d=0.06,afade=t=out:st=0.22:d=0.16,volume=1.5',
      dur: 0.38
    },
    {
      name: 'sfx_pop.mp3',
      expr: '0.70*sin(2*PI*(240+900*t)*t)*exp(-28*t)',
      af: 'highpass=f=180,afade=t=out:st=0.08:d=0.06,volume=1.3',
      dur: 0.14
    },
    {
      name: 'sfx_glitch.mp3',
      expr: '0.36*(random(0)-0.5)*(0.5+0.5*sin(2*PI*38*t))+0.26*sin(2*PI*980*t)*sin(2*PI*24*t)',
      af: 'highpass=f=450,afade=t=out:st=0.18:d=0.10,volume=1.1',
      dur: 0.28
    },
    {
      name: 'sfx_ding.mp3',
      expr: '0.45*sin(2*PI*1174.66*t)*exp(-6.5*t)+0.25*sin(2*PI*2349.32*t)*exp(-9*t)',
      af: 'afade=t=out:st=0.30:d=0.15,volume=1.2',
      dur: 0.45
    },
    {
      name: 'sfx_impact.mp3',
      expr: '0.78*sin(2*PI*72*exp(-2.2*t)*t)*exp(-4.5*t)+0.20*(random(0)-0.5)*exp(-14*t)',
      af: 'lowpass=f=420,afade=t=out:st=0.35:d=0.20,volume=1.45',
      dur: 0.55
    }
  ];

  const outMap = {};
  for (const s of specs) {
    const outPath = path.join(sfxDir, s.name);
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 800) {
      try {
        await runExec(ffmpegPath, [
          '-y', '-hide_banner', '-loglevel', 'error',
          '-f', 'lavfi',
          '-i', `aevalsrc=${s.expr}:s=44100:d=${s.dur}`,
          '-af', s.af,
          '-c:a', 'libmp3lame', '-b:a', '128k',
          outPath
        ]);
      } catch (_) {}
    }
    if (fs.existsSync(outPath)) {
      const key = s.name.replace(/^sfx_/, '').replace(/\.mp3$/, '');
      outMap[key] = outPath;
    }
  }
  return outMap;
}

module.exports = { ensureBuiltInSfx };
