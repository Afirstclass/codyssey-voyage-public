// 진입점: URL의 ?view= 값으로 진행자 창 / 스크린 창을 고른다.
import './styles.css';
import { startHost } from './host/host';
import { startScreen } from './screen/screen';
import { activeKey } from './state/store';

const root = document.querySelector<HTMLElement>('#app')!;

/** 단일 화면 모드 (X-01): 저장된 설정을 시작 전에 읽는다 */
function singleScreenSaved(): boolean {
  try {
    return JSON.parse(localStorage.getItem(activeKey(localStorage)) ?? 'null')?.state?.settings?.singleScreen === true;
  } catch {
    return false;
  }
}

if (new URLSearchParams(location.search).get('view') !== 'host') {
  startScreen(root);
} else if (!singleScreenSaved()) {
  startHost(root);
} else {
  // 한 창에 스크린 화면을 띄우고, 진행자 화면은 H 키로 여닫는 서랍으로
  root.innerHTML = `<div class="single-screen"></div><div class="host-drawer"></div><button class="drawer-toggle">진행자 화면 <kbd>H</kbd></button>`;
  const drawer = root.querySelector<HTMLElement>('.host-drawer')!;
  startScreen(root.querySelector<HTMLElement>('.single-screen')!);
  startHost(drawer);
  const toggle = () => drawer.classList.toggle('open');
  root.querySelector('.drawer-toggle')!.addEventListener('click', toggle);
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'h' && !(e.target as HTMLElement).matches('input, textarea, select')) toggle();
  });
}
