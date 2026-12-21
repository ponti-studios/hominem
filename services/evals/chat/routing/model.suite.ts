import { chatModel } from '../../lib/golden';
import { defineRoutingSuite } from './suite-factory';

export default await defineRoutingSuite({
  name: 'chat-routing-model',
  description: 'The model call that picks which tools a chat turn gets',
  router: chatModel,
});
