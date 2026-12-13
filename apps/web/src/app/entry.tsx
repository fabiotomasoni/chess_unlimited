import {createRoot} from 'react-dom/client';
import {App} from './main.tsx';
createRoot(document.getElementById('root')!).render(<App engineEnabled={new URLSearchParams(location.search).get('analysis')!=='off'}/>);
