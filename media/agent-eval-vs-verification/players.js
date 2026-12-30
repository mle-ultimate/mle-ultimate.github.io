export default async function (root) {
for (const body of root.querySelectorAll('tbody')) {
  const name = body.querySelector('.name'), button = document.createElement('button');
  button.type = 'button';
  button.append(...name.childNodes);
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => button.setAttribute('aria-expanded', body.classList.toggle('open')));
  name.append(button);
}
root.dataset.ready = '';
}
