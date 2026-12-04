// Use native links so keyboard navigation, modifier keys and item-specific URLs work.
const desktop = matchMedia('(min-width: 1024px)');
const menu = document.querySelector('.site-header nav a[href="/bag/"]');
const appLinks = [...document.querySelectorAll('a[href^="/bag-lab/"]')]
  .filter(link => !link.hasAttribute('data-bag-return'))
  .filter(link => /^\/bag-lab\/alpha(?:\.html)?\/?$/.test(link.pathname));
if (menu) appLinks.push(menu);

function setBagLinks() {
  if (menu) menu.href = desktop.matches ? '/bag-lab/alpha.html' : '/bag/';
  for (const link of appLinks) {
    if (desktop.matches) {
      link.target = '_blank';
      link.relList.add('noopener');
      link.setAttribute('aria-description', '새 탭에서 열림');
      link.title = '새 탭에서 열림';
    } else {
      link.removeAttribute('target');
      link.removeAttribute('aria-description');
      link.removeAttribute('title');
    }
  }
}
setBagLinks();
desktop.addEventListener('change', setBagLinks);

const bagReturn=document.querySelector('[data-bag-return]');
if(bagReturn && new URLSearchParams(location.search).get('from')==='bag'){
  bagReturn.hidden=false;
  bagReturn.addEventListener('click',event=>{
    if(event.ctrlKey||event.shiftKey||event.metaKey||event.altKey)return;
    if(document.referrer && new URL(document.referrer).origin===location.origin && new URL(document.referrer).pathname.startsWith('/bag-lab/')){
      event.preventDefault();history.back();
    }
  });
}
