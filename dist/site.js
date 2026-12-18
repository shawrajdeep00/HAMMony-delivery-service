'use strict';
(() => {
  const $ = (sel) => document.querySelector(sel);
  const all = (sel) => Array.from(document.querySelectorAll(sel));
  const html = document.documentElement;
  const mq = matchMedia('(max-width:760px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const frames = all('.frame'),
    dots = all('.stages button'),
    gallery = $('.gallery');
  const drive = $('#drive'),
    film = $('#film'),
    story = $('#story'),
    menu = $('#menu'),
    nav = $('#nav');
  const prefs = { easy: false, large: false, contrast: false, reduced: reduce.matches };
  const prefKeys = Object.keys(prefs);
  let current = 0,
    paused = false,
    heroVisible = true,
    userPaused = false;
  function readPrefs() {
    try {
      const loaded = JSON.parse(localStorage.getItem('hamm-access')) || {};
      prefKeys.forEach((k) => {
        if (typeof loaded[k] === 'boolean') prefs[k] = loaded[k];
      });
    } catch {}
  }
  readPrefs();
  fetch('/account', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((info) => {
      if (!info?.user) return;
      const link = $('#accountLink');
      link.textContent =
        info.user.role === 'customer'
          ? 'My parcels'
          : info.user.role === 'courier'
            ? 'My route'
            : info.user.role === 'staff'
              ? 'Dispatch'
              : 'Admin';
      link.href =
        info.user.role === 'customer'
          ? '/app#orders'
          : info.user.role === 'courier'
            ? '/team#courier'
            : '/team';
    })
    .catch(() => {});
  function setMenu(v) {
    document.body.classList.toggle('menu', v);
    menu.setAttribute('aria-expanded', String(v));
  }
  menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#menu')) setMenu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('menu')) {
      setMenu(false);
      menu.focus();
    }
  });
  const panels = all('main section[id]');
  const routes = all('nav a');
  function updateNav() {
    $('#mast').classList.toggle('solid', scrollY > 26);
    const section =
      panels.filter((el) => el.getBoundingClientRect().top <= innerHeight * 0.42).at(-1) || panels[0];
    const active = section.id === 'calculator' ? 'impact' : section.id;
    routes.forEach((a) =>
      a.hash === '#' + active
        ? a.setAttribute('aria-current', 'location')
        : a.removeAttribute('aria-current'),
    );
  }
  addEventListener('scroll', updateNav, { passive: true });
  addEventListener('resize', updateNav);
  updateNav();
  const observer = new IntersectionObserver(
    (items) => {
      items.forEach((item) => {
        if (item.isIntersecting) {
          item.target.classList.remove('wait');
          observer.unobserve(item.target);
        }
      });
    },
    { rootMargin: '0px 0px -3% 0px' },
  );
  all('.reveal').forEach((node) => {
    if (node.getBoundingClientRect().top > innerHeight && !reduce.matches) node.classList.add('wait');
    observer.observe(node);
  });

  function simple() {
    return prefs.easy || prefs.large;
  }
  function select(index, shouldScroll = false) {
    current = Math.max(0, Math.min(index, frames.length - 1));
    const showAll = simple() || mq.matches;
    frames.forEach((f, i) => {
      const b = f.querySelector('button');
      f.classList.toggle('selected', i === current);
      b.setAttribute('aria-expanded', String(showAll || i === current));
      if (showAll) {
        b.setAttribute('role', 'presentation');
        b.removeAttribute('aria-expanded');
        b.tabIndex = -1;
      } else {
        b.removeAttribute('role');
        b.removeAttribute('tabindex');
      }
      dots[i].setAttribute('aria-pressed', String(i === current));
    });
    if (mq.matches && !simple() && shouldScroll) {
      gallery.scrollTo({
        left: frames[current].offsetLeft - frames[0].offsetLeft,
        behavior: paused ? 'instant' : 'smooth',
      });
    }
  }
  frames.forEach((f, i) => {
    f.querySelector('button').addEventListener('click', () => select(i));
    dots[i].addEventListener('click', () => select(i, true));
    f.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || simple()) return;
      e.preventDefault();
      select(
        e.key === 'Home' ? 0 : e.key === 'End' ? 3 : current + (e.key === 'ArrowRight' ? 1 : -1),
        true,
      );
      frames[current].querySelector(mq.matches ? 'a' : 'button').focus({ preventScroll: true });
    });
  });
  let dragStart,
    moved = false;
  gallery.addEventListener('pointerdown', (e) => {
    if (simple() || (mq.matches && e.pointerType !== 'mouse') || e.target.closest('a') || e.button !== 0)
      return;
    dragStart = { x: e.clientX, i: current, left: gallery.scrollLeft };
    moved = false;
  });
  gallery.addEventListener('pointermove', (e) => {
    if (!dragStart || !(e.buttons & 1)) return;
    const dx = dragStart.x - e.clientX;
    if (Math.abs(dx) > 10 && !moved) {
      moved = true;
      gallery.setPointerCapture(e.pointerId);
    }
    if (moved && mq.matches) gallery.scrollLeft = dragStart.left + dx;
  });
  gallery.addEventListener('pointerup', (e) => {
    if (dragStart && moved && Math.abs(e.clientX - dragStart.x) > 30)
      select(dragStart.i + (e.clientX < dragStart.x ? 1 : -1), true);
    dragStart = null;
  });
  gallery.addEventListener('pointercancel', () => (dragStart = null));
  gallery.addEventListener(
    'scroll',
    () => {
      if (!mq.matches || simple()) return;
      const best = frames.reduce(
        (a, f, i) =>
          Math.abs(f.offsetLeft - frames[0].offsetLeft - gallery.scrollLeft) <
          Math.abs(frames[a].offsetLeft - frames[0].offsetLeft - gallery.scrollLeft)
            ? i
            : a,
        0,
      );
      if (best !== current) select(best);
    },
    { passive: true },
  );
  mq.addEventListener('change', () => {
    setMenu(false);
    select(current, true);
  });
  const sound = $('#sound');
  function showSoundState() {
    const label = drive.muted ? 'Turn on music' : 'Mute music';
    sound.title = label;
    sound.setAttribute('aria-label', label);
    sound.querySelector('use').setAttribute('href', drive.muted ? '#quiet' : '#voice');
  }
  drive.addEventListener('volumechange', showSoundState);
  sound.addEventListener('click', () => {
    drive.muted = !drive.muted;
    showSoundState();
    if (!drive.muted)
      drive.play().catch(() => {
        drive.muted = true;
        showSoundState();
      });
  });
  function syncMotion() {
    paused = userPaused || prefs.easy || prefs.reduced;
    sound.hidden = paused;
    html.classList.toggle('still', paused);
    all('.motion').forEach((b) => {
      const label = paused ? 'Play motion' : 'Pause motion';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.querySelector('use').setAttribute('href', paused ? '#play' : '#pause');
    });
    if (paused || !heroVisible || document.hidden || film.open || $('#settings').open) drive.pause();
    else drive.play().catch(() => {});
    window.streets?.pause(paused || document.hidden || film.open);
  }
  new IntersectionObserver(([entry]) => {
    heroVisible = entry.isIntersecting;
    syncMotion();
  }).observe($('#overview'));
  document.addEventListener('visibilitychange', syncMotion);
  all('.motion').forEach((b) =>
    b.addEventListener('click', () => {
      if (prefs.reduced) {
        prefs.reduced = false;
        userPaused = false;
        applyPrefs(true);
      } else {
        userPaused = !userPaused;
        syncMotion();
      }
    }),
  );
  function applyPrefs(save) {
    prefKeys.forEach((k) => {
      html.classList.toggle(k, prefs[k]);
      $('#' + k).checked = prefs[k];
    });
    if (save)
      try {
        localStorage.setItem('hamm-access', JSON.stringify(prefs));
      } catch {}
    select(current);
    syncMotion();
    updateNav();
  }
  prefKeys.forEach((k) =>
    $('#' + k).addEventListener('change', (e) => {
      prefs[k] = e.target.checked;
      if (k === 'reduced') userPaused = false;
      applyPrefs(true);
    }),
  );
  addEventListener('pageshow', () => {
    readPrefs();
    applyPrefs(false);
  });
  addEventListener('storage', (e) => {
    if (e.key === 'hamm-access') {
      readPrefs();
      applyPrefs(false);
    }
  });
  reduce.addEventListener('change', () => {
    prefs.reduced = reduce.matches;
    applyPrefs(false);
  });
  applyPrefs(false);

  all('[data-open]').forEach((button) =>
    button.addEventListener('click', () => {
      const modal = $('#' + button.dataset.open);
      modal.showModal();
      syncMotion();
      if (modal === film) {
        story.currentTime = 0;
        story.play().catch(() => {});
      }
    }),
  );
  all('dialog').forEach((d) => {
    d.querySelectorAll('.dismiss').forEach((b) => b.addEventListener('click', () => d.close()));
    d.addEventListener('click', (e) => {
      if (e.target !== d) return;
      const box = d.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
        d.close();
    });
  });
  film.addEventListener('close', () => {
    story.pause();
    syncMotion();
  });
  const speaker = $('#speak');
  let speaking = false;
  function finishVoice() {
    speaking = false;
    speaker.querySelector('span').textContent = 'Read overview aloud';
  }
  $('#settings').addEventListener('close', () => {
    if (speaking) {
      speechSynthesis.cancel();
      finishVoice();
    }
    syncMotion();
  });
  speaker.addEventListener('click', () => {
    if (speaking) {
      speechSynthesis.cancel();
      finishVoice();
      return;
    }
    const status = $('#speakStatus');
    status.textContent = '';
    if (!window.speechSynthesis) {
      status.textContent = 'Reading aloud is unavailable in this browser.';
      return;
    }
    const utterance = new SpeechSynthesisUtterance(
      [
        'Harmony. Delivery, together.',
        $('.lead p').textContent,
        'Choose Compare prices to get started. Pay on your chosen carrier’s website.',
        $('.intro>p').textContent,
        ...frames.map((f) => f.querySelector('p').textContent),
        ...all('.option-entry').map((f) => f.querySelector('p').textContent),
        'Open My parcels for updates.',
      ].join(' '),
    );
    utterance.lang = 'en-GB';
    utterance.rate = 0.95;
    utterance.onend = finishVoice;
    utterance.onerror = (e) => {
      if (!['interrupted', 'canceled'].includes(e.error))
        status.textContent = 'This device cannot play the overview aloud.';
      finishVoice();
    };
    speaker.querySelector('span').textContent = 'Stop reading';
    speaking = true;
    speechSynthesis.speak(utterance);
  });
  const toggles = all('[data-mode]');
  toggles.forEach((btn) =>
    btn.addEventListener('click', () => {
      const joint = btn.dataset.mode === 'shared';
      toggles.forEach((b) => b.setAttribute('aria-pressed', String(btn === b)));
      $('#visits').textContent = joint ? '3' : '6';
      $('#routeCopy').textContent = joint
        ? 'One cargo bike visits each address once with both parcels.'
        : 'Two vans visit each address separately, once for each carrier.';
      $('#cityMap').setAttribute(
        'aria-label',
        joint
          ? 'One cargo bike connects the hub and three addresses.'
          : 'Two separate van routes each visit the same three addresses.',
      );
      window.streets?.setShared(joint);
    }),
  );
})();
