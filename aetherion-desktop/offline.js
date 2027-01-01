// Runs in offline.html
const address = document.getElementById('address');
const message = document.getElementById('message');
const changing = window.location.hash === '#change';
let current;

if (changing) {
  document.getElementById('title').textContent = 'Change server';
  document.getElementById('help').textContent =
    'Use the address of any computer that runs Aetherion.';
}

document.querySelector('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  message.textContent = '';
  message.textContent = await window.aetherion.connect(address.value);
});

window.aetherion.getServer().then((server) => {
  current = server;
  address.value = server;
  // keep trying, unless somebody is typing another address
  if (!changing)
    setInterval(() => {
      if (address.value === current) window.aetherion.connect(current);
    }, 2000);
});
