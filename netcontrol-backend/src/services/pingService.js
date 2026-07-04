const { exec } = require('child_process');
const os = require('os');

// ── Real ICMP ping via system ping command — works on Linux/macOS/Windows ──
function pingHost(host, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const isWin = os.platform() === 'win32';
    const cmd = isWin
      ? `ping -n 1 -w ${timeoutMs} ${host}`
      : `ping -c 1 -W ${Math.ceil(timeoutMs / 1000)} ${host}`;

    exec(cmd, { timeout: timeoutMs + 1000 }, (err, stdout) => {
      if (err) return resolve({ host, alive: false, ms: null });

      const match = isWin
        ? (stdout.match(/Average = (\d+)ms/) || stdout.match(/time[=<]?(\d+)ms/))
        : stdout.match(/time[=<]?([\d.]+) ?ms/);

      const ms = match ? Math.round(parseFloat(match[1])) : null;
      resolve({ host, alive: ms !== null, ms });
    });
  });
}

module.exports = { pingHost };