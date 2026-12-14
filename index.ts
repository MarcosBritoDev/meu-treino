import './src/setup';
import { registerRootComponent } from 'expo';
import App from './App';
import { registerRestNotificationBackgroundHandler } from './src/utils/restNotifications';

registerRestNotificationBackgroundHandler();
registerRootComponent(App);
