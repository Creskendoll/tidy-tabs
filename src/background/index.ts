import { registerLifecycleListeners } from './lifecycle';
import { registerRouter } from './router';

registerLifecycleListeners();
registerRouter();

console.log('Tidy Tabs background service worker started.');
