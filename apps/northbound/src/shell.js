// Northbound ships as two complete builds of one prompt. Each runs in its own iframe so their
// globals, key handlers, audio and WebGL contexts stay apart. Astra 6.3 is the default; Opus 5.5
// is only fetched once the player asks for it, and the build being left is torn down so only
// one engine runs at a time.
//
// `keys` is the build's own bottom-left key hint, nudged right so the swap icon has the corner.
// `pads` are its on-screen touch controls on the left; the icon is lifted above them on touch.
const VERSIONS = {
  astra: { name: 'Astra 6.3', src: './astra.html', keys: 'body footer', pads: ['#steering', '#dial'] },
  opus: { name: 'Opus 5.5', src: './opus.html', keys: '#hint', pads: ['#tSteer'] },
};
const CORNER = 60; // px of the left edge kept free for the swap icon
const DEFAULT = 'astra';

const stage = document.getElementById('stage');
const swap = document.getElementById('swap');
const label = document.getElementById('swap-label');

let current = null;

const other = (key) => (key === 'astra' ? 'opus' : 'astra');

function describeSwap() {
  const target = VERSIONS[other(current)].name;
  label.textContent = `Try ${target}`;
  swap.setAttribute('aria-label', `Switch to the ${target} version. Now playing ${VERSIONS[current].name}.`);
  swap.title = `Switch to ${target}`;
  swap.style.setProperty('--lift', '0px');
}

// Keep the icon clear of the running build's controls.
function fit(frame, version) {
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc?.body || !win) return;

  if (!doc.getElementById('shell-fit')) {
    const style = doc.createElement('style');
    style.id = 'shell-fit';
    style.textContent = `${version.keys} { left: ${CORNER + 24}px !important; }`;
    doc.head.append(style);
  }

  let lift = 0;
  if (doc.body.classList.contains('touch')) {
    for (const selector of version.pads) {
      const rect = doc.querySelector(selector)?.getBoundingClientRect();
      // Only controls that sit in the bottom-left corner get in the icon's way.
      if (rect && rect.width && rect.left < 140 && rect.bottom > win.innerHeight * 0.4) {
        lift = Math.max(lift, win.innerHeight - rect.top + 10);
      }
    }
  }
  swap.style.setProperty('--lift', `${lift}px`);
}

function show(key) {
  current = key;
  const version = VERSIONS[key];

  stage.replaceChildren();
  const frame = document.createElement('iframe');
  frame.title = `Northbound, ${version.name} version`;
  frame.allow = 'fullscreen; autoplay; gamepad; accelerometer; gyroscope';
  frame.setAttribute('allowfullscreen', '');
  frame.addEventListener('load', () => {
    frame.classList.add('ready');
    // Keys only reach the game once its frame has focus.
    frame.contentWindow?.focus();

    const refit = () => fit(frame, version);
    refit();
    frame.contentWindow.addEventListener('resize', refit);
    // Both builds flag touch devices with body.touch, which can appear after load.
    new MutationObserver(refit).observe(frame.contentDocument.body, { attributes: true, attributeFilter: ['class'] });
  });
  frame.src = version.src;
  stage.append(frame);

  // Keep the choice in the URL so a link can open straight into Opus; Astra stays the bare URL.
  history.replaceState(null, '', key === DEFAULT ? location.pathname + location.search : '#opus');
  describeSwap();
}

swap.addEventListener('click', () => {
  show(other(current));
  swap.blur();
});

// Briefly show what the button does, which also covers touch screens that have no hover.
swap.classList.add('hint');
setTimeout(() => swap.classList.remove('hint'), 4500);

show(location.hash.toLowerCase() === '#opus' ? 'opus' : DEFAULT);
