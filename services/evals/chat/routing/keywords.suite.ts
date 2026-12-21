import { defineRoutingSuite } from './suite-factory';

export default await defineRoutingSuite({
  name: 'chat-routing-keywords',
  description: 'The same tool choice by keyword matching, with no model call',
  router: 'keywords',
});
