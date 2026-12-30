// Use uploaded photos first and local stock photography for missing covers.
(function () {
  const photos = {
    Electronics: '/images/electronics.jpg',
    Outdoors: '/images/camping.jpg',
    Home: '/images/home.jpg',
    Gaming: '/images/gaming.jpg',
    Other: '/images/hero.jpg'
  };
  const specific = [
    [/camera|dslr|lens/i, 'camera'],
    [/bicycle|bike|cycle/i, 'bicycle'],
    [/chair|seat/i, 'chair'],
    [/projector/i, 'projector'],
    [/console|playstation|gaming/i, 'gaming'],
    [/tent|camp/i, 'camping']
  ];
  function photoFor(item) {
    if (item.cover) return item.cover;
    const match = specific.find(([pattern]) => pattern.test(item.title));
    return match ? '/images/' + match[1] + '.jpg' : photos[item.cat] || photos.Other;
  }
  const originalRender = window.render;
  window.render = function () {
    originalRender();
    document.querySelectorAll('#listings .card').forEach(card => {
      const title = card.querySelector('h3')?.textContent;
      const item = items.find(entry => entry.title === title);
      if (!item) return;
      const photo = card.querySelector('.photo');
      photo.querySelectorAll('.emoji, img').forEach(el => el.remove());
      const img = document.createElement('img');
      img.src = photoFor(item);
      img.alt = item.title;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = () => { img.onerror = null; img.src = photos[item.cat] || photos.Other; };
      photo.prepend(img);
      if (!item.cover) {
        const label = document.createElement('span');
        label.className = 'stock-label';
        label.textContent = 'Sample photo';
        photo.append(label);
      }
    });
  };
  const originalOpen = window.openModal;
  window.openModal = function (type, id) {
    originalOpen(type, id);
    if (type !== 'listing') return;
    const item = items.find(entry => entry.id === id);
    const photo = document.querySelector('#modalcontent .photo');
    if (!item || !photo) return;
    photo.querySelectorAll('.emoji, img').forEach(el => el.remove());
    const img = document.createElement('img');
    img.src = photoFor(item);
    img.alt = item.title;
    photo.prepend(img);
    if (!item.cover) {
      const label = document.createElement('span');
      label.className = 'stock-label';
      label.textContent = 'Sample photo';
      photo.append(label);
    }
  };
  document.querySelectorAll('.categories .cat').forEach(button => {
    button.textContent = button.textContent.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim();
  });
  const hero = document.querySelector('.heroart');
  if (hero) {
    hero.replaceChildren();
    const img = document.createElement('img');
    img.src = '/images/hero.jpg';
    img.alt = 'Laptop and equipment on a desk';
    img.fetchPriority = 'high';
    hero.append(img);
  }
  const nav = document.querySelector('.nav');
  const menu = document.createElement('button');
  menu.className = 'menu-toggle';
  menu.type = 'button';
  menu.textContent = 'Menu';
  menu.setAttribute('aria-expanded', 'false');
  menu.setAttribute('aria-controls', 'main-nav');
  const links = nav.querySelector('.navlinks');
  links.id = 'main-nav';
  nav.insertBefore(menu, links);
  menu.addEventListener('click', () => {
    const open = nav.classList.toggle('menu-open');
    menu.setAttribute('aria-expanded', String(open));
    menu.textContent = open ? 'Close' : 'Menu';
  });
  links.addEventListener('click', event => {
    if (!event.target.closest('a, button')) return;
    nav.classList.remove('menu-open');
    menu.setAttribute('aria-expanded', 'false');
    menu.textContent = 'Menu';
  });
  window.render();
}());
