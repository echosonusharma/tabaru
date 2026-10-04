/* Tabaru site themes. Tokens are copied from app/scripts/features/theme/index.ts
   so the site and the extension stay in step. */
(function () {
  var THEMES = {
    tabaru: {
      name: 'Tabaru',
      v: {
        '--bg': '#1a1912', '--panel': '#1e1c14', '--sidebar': '#100f0a',
        '--border': '#2e2a1e', '--border-2': '#4a4030',
        '--accent': '#cfa738', '--accent-rgb': '207, 167, 56', '--accent-hover': '#e0bc4a',
        '--fg': '#f0e6c0', '--fg-rgb': '240, 230, 192',
        '--modal-bg': 'rgba(22, 20, 14, 0.80)', '--backdrop-bg': 'rgba(10, 10, 6, 0.6)',
        '--muted-rgb': '90, 80, 64'
      }
    },
    forest: {
      name: 'Forest',
      v: {
        '--bg': '#111c15', '--panel': '#131e16', '--sidebar': '#0d1610',
        '--border': '#253d28', '--border-2': '#3a5530',
        '--accent': '#a0c030', '--accent-rgb': '160, 192, 48', '--accent-hover': '#b8d840',
        '--fg': '#c4d8a0', '--fg-rgb': '196, 216, 160',
        '--modal-bg': 'rgba(12, 22, 14, 0.80)', '--backdrop-bg': 'rgba(0, 8, 2, 0.6)',
        '--muted-rgb': '82, 112, 64'
      }
    },
    mocha: {
      name: 'Mocha',
      v: {
        '--bg': '#1e1e2e', '--panel': '#181825', '--sidebar': '#11111b',
        '--border': '#313244', '--border-2': '#45475a',
        '--accent': '#cba6f7', '--accent-rgb': '203, 166, 247', '--accent-hover': '#d4b8ff',
        '--fg': '#cdd6f4', '--fg-rgb': '205, 214, 244',
        '--modal-bg': 'rgba(24, 24, 37, 0.80)', '--backdrop-bg': 'rgba(17, 17, 27, 0.6)',
        '--muted-rgb': '88, 91, 112'
      }
    },
    midnight: {
      name: 'Midnight',
      v: {
        '--bg': '#0d1117', '--panel': '#161b24', '--sidebar': '#0a0d14',
        '--border': '#21262d', '--border-2': '#30475e',
        '--accent': '#58a6ff', '--accent-rgb': '88, 166, 255', '--accent-hover': '#79b8ff',
        '--fg': '#c9d1d9', '--fg-rgb': '201, 209, 217',
        '--modal-bg': 'rgba(13, 17, 23, 0.80)', '--backdrop-bg': 'rgba(5, 8, 14, 0.6)',
        '--muted-rgb': '48, 71, 94'
      }
    }
  };

  var KEY = 'tabaru-site-theme';
  var current = 'tabaru';

  function read() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function write(id) {
    try { localStorage.setItem(KEY, id); } catch (e) { /* storage blocked: theme just won't persist */ }
  }

  function paint(id) {
    var theme = THEMES[id] || THEMES.tabaru;
    var root = document.documentElement;
    Object.keys(theme.v).forEach(function (k) { root.style.setProperty(k, theme.v[k]); });
    root.setAttribute('data-theme', id);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.v['--sidebar']);
    current = id;
    var buttons = document.querySelectorAll('[data-theme-set]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed', buttons[i].getAttribute('data-theme-set') === id ? 'true' : 'false');
    }
    document.dispatchEvent(new CustomEvent('tabaru-theme', { detail: { id: id } }));
  }

  var saved = read();
  paint(THEMES[saved] ? saved : 'tabaru');

  document.addEventListener('DOMContentLoaded', function () {
    paint(current);
    document.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-theme-set]');
      if (!btn) return;
      var id = btn.getAttribute('data-theme-set');
      if (!THEMES[id]) return;
      write(id);
      paint(id);
    });
  });

  window.TabaruTheme = { themes: THEMES, get: function () { return current; } };
})();
